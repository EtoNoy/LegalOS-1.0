create table if not exists public.document_saved_views (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  filters jsonb not null check (
    jsonb_typeof(filters) = 'object'
    and octet_length(filters::text) <= 16384
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists document_saved_views_owner_name_unique
  on public.document_saved_views (firm_id, user_id, lower(name));

create index if not exists document_saved_views_owner_updated_idx
  on public.document_saved_views (firm_id, user_id, updated_at desc);

alter table public.document_saved_views enable row level security;

create policy "Users read their own document views"
  on public.document_saved_views for select to authenticated
  using (user_id = (select auth.uid()) and public.is_firm_member(firm_id));

create policy "Users create their own document views"
  on public.document_saved_views for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_firm_member(firm_id));

create policy "Users update their own document views"
  on public.document_saved_views for update to authenticated
  using (user_id = (select auth.uid()) and public.is_firm_member(firm_id))
  with check (user_id = (select auth.uid()) and public.is_firm_member(firm_id));

create policy "Users delete their own document views"
  on public.document_saved_views for delete to authenticated
  using (user_id = (select auth.uid()) and public.is_firm_member(firm_id));

grant select, insert, update, delete on public.document_saved_views to authenticated;
