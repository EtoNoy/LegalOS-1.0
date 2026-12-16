create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  preferences jsonb not null check (
    jsonb_typeof(preferences) = 'object'
    and octet_length(preferences::text) <= 32768
  ),
  updated_at timestamptz not null default now()
);

alter table public.user_preferences enable row level security;

create policy "Users read their own preferences"
  on public.user_preferences for select to authenticated
  using (user_id = (select auth.uid()));

create policy "Users create their own preferences"
  on public.user_preferences for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "Users update their own preferences"
  on public.user_preferences for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Users delete their own preferences"
  on public.user_preferences for delete to authenticated
  using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.user_preferences to authenticated;
