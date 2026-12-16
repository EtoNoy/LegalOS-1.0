create table if not exists public.firm_member_preferences (
  firm_id uuid not null references public.firms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  section text not null check (section in ('document_library','workspace','notifications','calendar','appearance','communications')),
  value jsonb not null check (
    jsonb_typeof(value) = 'object'
    and octet_length(value::text) <= 16384
  ),
  updated_at timestamptz not null default now(),
  primary key (firm_id, user_id, section)
);

create index if not exists firm_member_preferences_user_idx
  on public.firm_member_preferences (user_id, firm_id);

alter table public.firm_member_preferences enable row level security;

create policy "Users read their own firm preferences"
  on public.firm_member_preferences for select to authenticated
  using (user_id = (select auth.uid()) and public.is_firm_member(firm_id));

create policy "Users create their own firm preferences"
  on public.firm_member_preferences for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_firm_member(firm_id));

create policy "Users update their own firm preferences"
  on public.firm_member_preferences for update to authenticated
  using (user_id = (select auth.uid()) and public.is_firm_member(firm_id))
  with check (user_id = (select auth.uid()) and public.is_firm_member(firm_id));

create policy "Users delete their own firm preferences"
  on public.firm_member_preferences for delete to authenticated
  using (user_id = (select auth.uid()) and public.is_firm_member(firm_id));

grant select, insert, update, delete on public.firm_member_preferences to authenticated;
