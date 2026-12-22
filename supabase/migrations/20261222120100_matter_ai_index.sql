-- Opt-in only. The hosted scheduler is installed below when Supabase extensions exist.
create table private.ai_firms(firm_id uuid primary key references public.firms on delete cascade);
create table private.ai_jobs(
 document_id uuid primary key references public.documents on delete cascade,
 firm_id uuid not null references private.ai_firms on delete cascade,
 matter_id uuid not null references public.matters on delete cascade,
 version_id uuid references public.document_versions on delete cascade,
 generation uuid not null default gen_random_uuid(),
 state text not null default 'queued' check(state in ('queued','sent','running','ready','failed')),
 attempts int not null default 0, due timestamptz not null default now(),
 ticket uuid unique, lease uuid unique, failure text
);
create index ai_due on private.ai_jobs(due) where state in ('queued','sent','running');
create index ai_matter on private.ai_jobs(firm_id,matter_id);
create table private.ai_chunks(
 document_id uuid not null references private.ai_jobs on delete cascade,
 ordinal int not null, body text not null check(length(body) between 1 and 1200),
 embedding real[] not null check(array_ndims(embedding)=1 and cardinality(embedding)=384 and array_position(embedding,null) is null),
 primary key(document_id,ordinal)
);
create table private.ai_dispatch_config(
 singleton boolean primary key default true check(singleton),
 endpoint text not null check(endpoint ~ '^https://[a-z0-9]+[.]supabase[.]co/functions/v1/matter-index$'),
 anon_key text not null
);
alter table private.ai_firms enable row level security;
alter table private.ai_jobs enable row level security;
alter table private.ai_chunks enable row level security;
alter table private.ai_dispatch_config enable row level security;
revoke all on private.ai_firms,private.ai_jobs,private.ai_chunks,private.ai_dispatch_config from public,anon,authenticated,service_role;

create function private.ai_enqueue() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and (old.firm_id,old.matter_id,old.status,old.current_version_id,old.description)
 is not distinct from (new.firm_id,new.matter_id,new.status,new.current_version_id,new.description) then return new; end if;
 delete from private.ai_jobs where document_id=new.id;
 if new.status<>'archived' and new.matter_id is not null and
 (new.current_version_id is not null or (new.storage_path is null and nullif(btrim(new.description),'') is not null))
 and exists(select from private.ai_firms where firm_id=new.firm_id) then
   insert into private.ai_jobs(document_id,firm_id,matter_id,version_id)
   values(new.id,new.firm_id,new.matter_id,new.current_version_id);
 end if;
 return new;
end $$;
revoke all on function private.ai_enqueue() from public,anon,authenticated;
create trigger ai_queue_document after insert or update on public.documents
for each row execute function private.ai_enqueue();

-- The ticket is consumed once. Only the service worker can claim and complete a job.
create function public.ai_claim(_ticket uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare j private.ai_jobs; payload jsonb;
begin
 update private.ai_jobs set ticket=null,lease=gen_random_uuid(),state='running',due=now()+interval '3 minutes'
 where ticket=_ticket and state='sent' and due>now() returning * into j;
 if not found then return null; end if;
 select jsonb_build_object('lease',j.lease,'firm',d.firm_id,'doc',d.id,'path',v.storage_path,
 'version',v.id,'size',v.file_size,'digest',v.content_sha256,'filename',v.original_filename,
 'description',case when j.version_id is null then d.description end)
 into payload from public.documents d left join public.document_versions v on v.id=j.version_id
 and v.document_id=d.id and v.firm_id=d.firm_id and v.status='available' and v.storage_cleaned_at is null
 where d.id=j.document_id and d.firm_id=j.firm_id and d.matter_id=j.matter_id and d.status<>'archived'
 and d.current_version_id is not distinct from j.version_id and (j.version_id is null or v.id is not null);
 return payload;
end $$;

create function public.ai_finish(_lease uuid,_chunks jsonb,_failure text) returns boolean
language plpgsql security definer set search_path='' as $$
declare j private.ai_jobs;
begin
 select * into j from private.ai_jobs where lease=_lease;
 if not found then return false; end if;
 perform 1 from public.documents where id=j.document_id and firm_id=j.firm_id and matter_id=j.matter_id
 and current_version_id is not distinct from j.version_id and status<>'archived' for share;
 if not found then return false; end if;
 perform 1 from public.matters where id=j.matter_id and firm_id=j.firm_id for share;
 if not found then return false; end if;
 if j.version_id is not null then
  perform 1 from public.document_versions where id=j.version_id and document_id=j.document_id and firm_id=j.firm_id
  and status='available' and storage_cleaned_at is null for share;
  if not found then return false; end if;
 end if;
 select * into j from private.ai_jobs where lease=_lease and state='running' and due>now() for update;
 if not found then return false; end if;
 if _failure is not null then
  update private.ai_jobs set lease=null,state=case when attempts>=3 or _failure='unsupported' then 'failed' else 'queued' end,
   failure=case when _failure='unsupported' then 'unsupported' else 'processing' end,due=now()+interval '1 minute'*attempts
   where document_id=j.document_id;
  return true;
 end if;
 if _chunks is null or jsonb_typeof(_chunks)<>'array' or jsonb_array_length(_chunks) not between 1 and 32 then raise exception 'Invalid chunks';end if;
 insert into private.ai_chunks(document_id,ordinal,body,embedding)
 select j.document_id,n,chunk->>'body',array(select jsonb_array_elements_text(chunk->'embedding')::real)
 from jsonb_array_elements(_chunks) with ordinality items(chunk,n);
 update private.ai_jobs set state='ready',lease=null,failure=null where document_id=j.document_id;
 return true;
end $$;
revoke all on function public.ai_claim(uuid),public.ai_finish(uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.ai_claim(uuid),public.ai_finish(uuid,jsonb,text) to service_role;

-- One-minute drain, bounded retries and lease expiry. No document text in HTTP payload.
create function private.ai_dispatch() returns void language plpgsql security definer set search_path='' as $$
declare config private.ai_dispatch_config; job record;
begin
 select * into config from private.ai_dispatch_config;
 if not found then return; end if;
 update private.ai_jobs set state='failed',failure='expired',ticket=null,lease=null
 where state in ('sent','running','queued') and due<=now() and attempts>=3;
 for job in
  update private.ai_jobs set ticket=gen_random_uuid(),lease=null,state='sent',attempts=attempts+1,due=now()+interval '2 minutes'
  where document_id in (select document_id from private.ai_jobs where state in ('queued','sent','running') and attempts<3
  and due<=now() order by due limit 4 for update skip locked) returning ticket
 loop
  perform net.http_post(url:=config.endpoint,headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||config.anon_key),
   body:=jsonb_build_object('ticket',job.ticket),timeout_milliseconds:=55000);
 end loop;
end $$;
revoke all on function private.ai_dispatch() from public,anon,authenticated,service_role;

-- Keep plain PostgreSQL migration replay usable without optional extensions.
do $install$
begin
 if exists(select from pg_available_extensions where name='vector') then
  create extension if not exists vector with schema extensions;
  create index ai_vector_cosine on private.ai_chunks using hnsw ((embedding::extensions.vector(384)) extensions.vector_cosine_ops);
 end if;
 if (select count(*) from pg_available_extensions where name in ('pg_cron','pg_net'))=2 then
  create extension if not exists pg_cron;
  create extension if not exists pg_net with schema extensions;
  perform cron.schedule('legalos-matter-index','* * * * *','select private.ai_dispatch()');
 end if;
end $install$;

create function public.ai_match(_firm uuid,_matter uuid,_query real[],_terms text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb; distance text;
begin
 if auth.uid() is null or public.has_firm_role(_firm,array['owner','solicitor']::public.firm_role[]) is not true
 or public.is_firm_member(_firm) is not true or public.can_access_matter(_matter) is not true
 or not exists(select from public.matters where id=_matter and firm_id=_firm)
 then raise exception 'Unavailable';end if;
 if cardinality(_query) is distinct from 384 or length(_terms)>500 then raise exception 'Invalid query';end if;
 distance:=case when to_regtype('extensions.vector') is not null then
 'c.embedding::extensions.vector(384) operator(extensions.<=>) $3::extensions.vector(384)'
 else '1-(select sum(a*b) from unnest(c.embedding,$3) as u(a,b))' end;
 execute format($q$
 with candidates as materialized (
 select d.id,d.name,v.id version,v.version_number,c.ordinal,c.body,j.generation,%1$s as distance,
 ts_rank_cd(to_tsvector('english',c.body),plainto_tsquery('english',$4)) lexical
 from private.ai_chunks c join private.ai_jobs j on j.document_id=c.document_id
 join public.documents d on d.id=j.document_id and d.firm_id=j.firm_id and d.matter_id=j.matter_id
 left join public.document_versions v on v.id=j.version_id and v.document_id=d.id and v.firm_id=d.firm_id
 where j.firm_id=$1 and j.matter_id=$2 and j.state='ready' and d.status<>'archived'
 and d.current_version_id is not distinct from j.version_id
 and (j.version_id is null or (v.status='available' and v.storage_cleaned_at is null))
 and public.can_access_document(d.id,d.firm_id)
 order by %1$s limit 48
 ), ranked as (
 select *,row_number() over(partition by id order by distance-lexical,ordinal) as preference
 from candidates where distance<0.22 or lexical>0
 )
 select coalesce(jsonb_agg(to_jsonb(r) order by preference,distance-lexical,id,ordinal),'[]'::jsonb)
 from (select * from ranked order by preference,distance-lexical,id,ordinal limit 8) r
 $q$,distance) into result using _firm,_matter,_query,_terms;
 perform public.record_matter_ai_access(_firm,_matter,array(select distinct (x->>'version')::uuid from jsonb_array_elements(result) x where x->>'version' is not null),'return');
 return result;
end $$;
revoke all on function public.ai_match(uuid,uuid,real[],text) from public,anon;
grant execute on function public.ai_match(uuid,uuid,real[],text) to authenticated;
