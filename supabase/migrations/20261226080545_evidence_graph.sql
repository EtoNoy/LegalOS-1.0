-- A directed, source-specific edge per claim. Never join identities by name.
create table private.ai_edges(
 id uuid primary key default gen_random_uuid(),
 firm_id uuid not null, matter_id uuid not null references public.matters on delete cascade,
 document_id uuid not null references public.documents on delete cascade,
 version_id uuid not null references public.document_versions on delete cascade,
 generation uuid not null, ordinal int not null, position_in_chunk int not null,
 retired timestamptz, page int, claim jsonb not null, captured timestamptz not null default clock_timestamp(),
 unique(generation,ordinal,position_in_chunk)
);
create index ai_edges_scope on private.ai_edges(firm_id,matter_id,captured desc,id);
create index ai_edges_document on private.ai_edges(document_id,version_id);
create table private.ai_decisions(
 edge uuid references private.ai_edges on delete cascade,
 revision int not null check(revision>0), reviewer uuid not null,
 decided timestamptz not null default clock_timestamp(),
 verdict text not null check(verdict in ('approved','rejected','corrected')),
 correction text, primary key(edge,revision),
 check((verdict='corrected')=(correction is not null))
);
alter table private.ai_edges enable row level security;
alter table private.ai_decisions enable row level security;
revoke all on private.ai_edges,private.ai_decisions from public,anon,authenticated;

create function private.publish_edges(doc uuid) returns void language sql set search_path='' as $$
 insert into private.ai_edges(firm_id,matter_id,document_id,version_id,generation,ordinal,position_in_chunk,page,claim)
 select j.firm_id,j.matter_id,j.document_id,j.version_id,j.generation,c.ordinal,x.n,c.page_number,x.claim
 from private.ai_jobs j join private.ai_chunks c using(document_id)
 cross join lateral jsonb_array_elements(c.claims) with ordinality x(claim,n)
 where (doc is null or j.document_id=doc) and j.state='ready' and j.version_id is not null and not c.is_ocr
 on conflict(generation,ordinal,position_in_chunk) do nothing
$$;
create function private.publish_ready_edges() returns trigger language plpgsql set search_path='' as $$
begin
 perform private.publish_edges(new.document_id);
 return new;
end $$;
revoke all on function private.publish_edges(uuid),private.publish_ready_edges() from public,anon,authenticated;
create trigger publish_ready_edges after update of state on private.ai_jobs
 for each row when (new.state='ready' and old.state<>'ready') execute function private.publish_ready_edges();
select private.publish_edges(null);
create function private.retire_edges() returns trigger language plpgsql set search_path='' as $$
begin
 update private.ai_edges set retired=statement_timestamp() where generation=old.generation and retired is null;
 return old;
end $$;
revoke all on function private.retire_edges() from public,anon,authenticated;
create trigger retire_edges before delete on private.ai_jobs
 for each row execute function private.retire_edges();

-- Historical rows remain visible only with access to the original document and matter.
create function public.ai_graph(_firm uuid,_matter uuid,_history boolean,_offset int,_filter text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 perform public.record_matter_ai_access(_firm,_matter,'{}','read');
 if _offset is null or _offset<0 or _filter is null or length(_filter)>240 or _history is null then raise exception 'Invalid request'; end if;
 with eligible as (
 select e.*,d.name,v.version_number,
   coalesce(e.retired is null and d.current_version_id=e.version_id and j.generation=e.generation and j.state='ready'
    and c.claims->(e.position_in_chunk-1)=e.claim,false) as live
 from private.ai_edges e
 join public.documents d on d.id=e.document_id and d.firm_id=e.firm_id and d.matter_id=e.matter_id
 join public.document_versions v on v.id=e.version_id and v.document_id=d.id and v.firm_id=d.firm_id
 left join private.ai_jobs j on j.document_id=d.id and j.matter_id=e.matter_id and j.firm_id=e.firm_id and j.version_id=e.version_id
 left join private.ai_chunks c on c.document_id=j.document_id and c.ordinal=e.ordinal
 where e.firm_id=_firm and e.matter_id=_matter and d.status<>'archived' and v.status='available'
   and v.storage_cleaned_at is null and public.can_access_document(d.id,_firm)
 ), rows as (
 select e.id,e.version_id,e.name,e.version_number,e.page,e.ordinal,e.claim,e.captured,e.retired,e.live,
 coalesce((select jsonb_agg(to_jsonb(a) order by revision desc) from
 (select revision,reviewer,decided,verdict,correction from private.ai_decisions where edge=e.id order by revision desc limit 50) a),'[]') as decisions
 from eligible e where (_history or e.live)
 and (_filter='' or strpos(lower(e.name||' '||(e.claim->>'quote')),lower(_filter))>0 or exists(
 select from private.ai_decisions a where a.edge=e.id and strpos(lower(a.correction),lower(_filter))>0))
 order by e.captured desc,e.id limit 26 offset _offset
 )
 select jsonb_build_object('canReview',public.has_firm_role(_firm,array['solicitor']::public.firm_role[]),
 'edges',coalesce(jsonb_agg(to_jsonb(r) order by captured desc,id),'[]')) into result from rows r;
 return result;
end $$;

create function public.ai_decide(_firm uuid,_matter uuid,_edge uuid,_expected int,_verdict text,_correction text)
returns int language plpgsql security definer set search_path='' as $$
declare e private.ai_edges; last_revision int;
begin
 if public.has_firm_role(_firm,array['solicitor']::public.firm_role[]) is not true then raise exception 'Unavailable';end if;
 select * into e from private.ai_edges where id=_edge and retired is null and firm_id=_firm and matter_id=_matter;
 if not found then raise exception 'Unavailable';end if;
 perform public.record_matter_ai_access(_firm,_matter,array[e.version_id],'return');
 perform 1 from private.ai_jobs j join private.ai_chunks c using(document_id)
 where j.document_id=e.document_id and j.generation=e.generation and j.version_id=e.version_id
 and j.firm_id=_firm and j.matter_id=_matter and j.state='ready' and c.ordinal=e.ordinal
 and c.claims->(e.position_in_chunk-1)=e.claim for share of j,c;
 if not found then raise exception 'Unavailable';end if;
 perform 1 from private.ai_edges where id=_edge for update;
 select coalesce(max(revision),0) into last_revision from private.ai_decisions where edge=_edge;
 if last_revision is distinct from _expected then raise exception 'Review changed';end if;
 if _correction is not null and (length(_correction)>240 or _correction !~ '[^[:space:]]' or _correction ~ '[[:cntrl:]]') then raise exception 'Invalid correction';end if;
 insert into private.ai_decisions(edge,revision,reviewer,verdict,correction)
 values(_edge,last_revision+1,auth.uid(),_verdict,btrim(_correction));
 return last_revision+1;
end $$;
revoke all on function public.ai_graph(uuid,uuid,boolean,int,text),public.ai_decide(uuid,uuid,uuid,int,text,text) from public,anon,authenticated;
grant execute on function public.ai_graph(uuid,uuid,boolean,int,text),public.ai_decide(uuid,uuid,uuid,int,text,text) to authenticated;
