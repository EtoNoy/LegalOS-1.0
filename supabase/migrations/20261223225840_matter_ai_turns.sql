-- User-owned notes. Never treat stored text or labels as verified evidence.
create table public.matter_ai_turns (
  actor_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  firm_id uuid not null,
  matter_id uuid not null references public.matters(id) on delete cascade,
  thread_id uuid not null,
  turn_id uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  question text not null check (length(btrim(question)) between 1 and 500),
  answer text check (length(answer) between 1 and 6000),
  versions uuid[] not null check (cardinality(versions)<=12 and array_ndims(versions)<=1
    and array_position(versions,null) is null and (answer is null or cardinality(versions)>0)),
  sources jsonb not null check (jsonb_typeof(sources)='array' and jsonb_array_length(sources)<=12
    and octet_length(sources::text)<=24000),
  primary key(actor_id,firm_id,matter_id,thread_id,turn_id)
);
create index matter_ai_recent on public.matter_ai_turns(actor_id,firm_id,matter_id,created_at desc);
alter table public.matter_ai_turns enable row level security;
revoke all on public.matter_ai_turns from public,anon,authenticated;
grant select,delete on public.matter_ai_turns to authenticated;
grant insert(firm_id,matter_id,thread_id,turn_id,question,answer,versions,sources),
  update(answer,versions,sources) on public.matter_ai_turns to authenticated;

-- ALL also applies the USING condition to inserted and updated rows.
create policy private_current_turns on public.matter_ai_turns for all to authenticated using (
  actor_id=(select auth.uid())
  and public.is_firm_member(firm_id)
  and public.has_firm_role(firm_id,array['owner','solicitor']::public.firm_role[])
  and exists (select 1 from public.matters m where m.id=matter_ai_turns.matter_id
    and m.firm_id=matter_ai_turns.firm_id and public.can_access_matter(m.id))
  and versions <@ array(
    select v.id from public.document_versions v join public.documents d
      on d.id=v.document_id and d.current_version_id=v.id and d.firm_id=v.firm_id
    where d.firm_id=matter_ai_turns.firm_id and d.matter_id=matter_ai_turns.matter_id
      and v.id=any(matter_ai_turns.versions) and d.status<>'archived'
      and v.status='available' and v.storage_cleaned_at is null
      and public.can_access_document(d.id,d.firm_id))
);
