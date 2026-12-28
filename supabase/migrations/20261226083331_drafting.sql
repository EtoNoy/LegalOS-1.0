-- Matter-scoped, append-only working copies, separate from filed evidence.
create table private.legal_drafts(
 firm_id uuid not null references public.firms on delete cascade,
 matter_id uuid not null references public.matters on delete cascade,
 draft uuid not null, revision integer not null check(revision>0),
 title text not null check(length(title) between 1 and 160 and title ~ '[^[:space:]]'),
 body jsonb not null check(jsonb_typeof(body)='object' and body @> '{"type":"doc"}' and
   jsonb_typeof(body->'content') is not distinct from 'array' and octet_length(body::text)<=300000),
 author uuid not null, saved timestamptz not null default clock_timestamp(),
 primary key(firm_id,matter_id,draft,revision)
);
alter table private.legal_drafts enable row level security;
revoke all on private.legal_drafts from public,anon,authenticated;
create function public.drafting_read(_firm uuid,_matter uuid,_draft uuid,_revision int)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if not exists(select from public.matters where id=_matter and firm_id=_firm)
 or public.is_firm_member(_firm) is not true or public.can_access_matter(_matter) is not true
 or public.has_firm_role(_firm,array['owner','solicitor']::public.firm_role[]) is not true then raise exception 'Unavailable';end if;
 if _draft is null then
  select coalesce(jsonb_agg(to_jsonb(h) order by saved desc),'[]') into result from (
    select distinct on(draft) draft,revision,title,saved from private.legal_drafts
    where firm_id=_firm and matter_id=_matter order by draft,revision desc
  ) h;
 else
  select jsonb_build_object('draft',draft,'revision',revision,'title',title,'saved',saved,'body',body,'author',author)
  into result from private.legal_drafts where firm_id=_firm and matter_id=_matter and draft=_draft
   and (_revision is null or revision=_revision) order by revision desc limit 1;
  if not found then raise exception 'Unavailable';end if;
 end if;
 return result;
end $$;

create function public.drafting_save(_firm uuid,_matter uuid,_draft uuid,_expected int,_title text,_body jsonb)
returns int language plpgsql security definer set search_path='' as $$
declare prior private.legal_drafts;
begin
 perform 1 from public.matters where id=_matter and firm_id=_firm for share;
 if not found or public.is_firm_member(_firm) is not true or public.can_access_matter(_matter) is not true
 or public.has_firm_role(_firm,array['owner','solicitor']::public.firm_role[]) is not true then raise exception 'Unavailable';end if;
 -- Lock order: matter, then per-draft transaction lock, including first save.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(_matter::text||_draft::text,0));
 select * into prior from private.legal_drafts where firm_id=_firm and matter_id=_matter and draft=_draft order by revision desc limit 1;
 if prior.revision=_expected+1 and prior.author=auth.uid() and prior.title=_title and prior.body=_body then return prior.revision;end if;
 if coalesce(prior.revision,0) is distinct from _expected then raise exception 'Draft changed';end if;
 insert into private.legal_drafts(firm_id,matter_id,draft,revision,title,body,author)
 values(_firm,_matter,_draft,_expected+1,_title,_body,auth.uid());
 return _expected+1;
end $$;
revoke all on function public.drafting_read(uuid,uuid,uuid,int),public.drafting_save(uuid,uuid,uuid,int,text,jsonb) from public,anon,authenticated;
grant execute on function public.drafting_read(uuid,uuid,uuid,int),public.drafting_save(uuid,uuid,uuid,int,text,jsonb) to authenticated;
