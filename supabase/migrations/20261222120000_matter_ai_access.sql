-- Access receipts contain identifiers only. No browser table access.
create table public.matter_ai_access (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null,
  matter_id uuid not null,
  actor_id uuid not null,
  version_ids uuid[] not null,
  phase text not null check (phase in ('read','gateway','return')),
  created_at timestamptz not null default now()
);
create index matter_ai_access_scope on public.matter_ai_access(firm_id,matter_id,created_at desc);
alter table public.matter_ai_access enable row level security;
revoke all on public.matter_ai_access from public, anon, authenticated;

create function public.record_matter_ai_access(_firm uuid,_matter uuid,_versions uuid[],_phase text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare receipt uuid; matches integer;
begin
  if _versions is null or cardinality(_versions)>12 or array_ndims(_versions)>1
     or _phase is null or _phase not in ('read','gateway','return')
     or (_phase='gateway' and cardinality(_versions)=0) then
    raise exception 'Invalid request';
  end if;
  if auth.uid() is null or public.is_firm_member(_firm) is not true
     or public.has_firm_role(_firm,array['owner','solicitor']::public.firm_role[]) is not true then
    raise exception 'Unavailable';
  end if;
  perform 1 from public.documents d where d.firm_id=_firm and d.matter_id=_matter
    and d.current_version_id=any(_versions) order by d.id for share;
  perform 1 from public.matters where id=_matter and firm_id=_firm for share;
  if not found or public.can_access_matter(_matter) is not true then
    raise exception 'Unavailable';
  end if;
  perform 1 from public.document_versions v join public.documents d
    on d.id=v.document_id and d.current_version_id=v.id and d.firm_id=v.firm_id
    where v.firm_id=_firm and d.matter_id=_matter and d.status <> 'archived'
      and v.id=any(_versions) and v.status='available' and v.storage_cleaned_at is null
      and public.can_access_document(d.id,_firm)
    order by v.id for share of v;
    get diagnostics matches = row_count;
    if matches <> cardinality(_versions) then raise exception 'Unavailable'; end if;
  insert into public.matter_ai_access(firm_id,matter_id,actor_id,version_ids,phase)
  values(_firm,_matter,auth.uid(),_versions,_phase) returning id into receipt;
  return receipt;
end $$;
revoke all on function public.record_matter_ai_access(uuid,uuid,uuid[],text) from public,anon;
grant execute on function public.record_matter_ai_access(uuid,uuid,uuid[],text) to authenticated;
