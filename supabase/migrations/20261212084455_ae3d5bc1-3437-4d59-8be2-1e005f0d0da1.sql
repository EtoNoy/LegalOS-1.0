
create type public.firm_role as enum ('owner','solicitor','staff');
create type public.membership_status as enum ('active','suspended','revoked');

create or replace function public.set_updated_at() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end; $$;

-- Profiles
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;

create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name',''), coalesce(new.email,''))
  on conflict (id) do nothing;
  return new;
end; $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
create trigger profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();

-- Firms
create table public.firms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 200),
  contact_email text,
  phone text,
  address text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, update on public.firms to authenticated;
grant all on public.firms to service_role;
alter table public.firms enable row level security;
create trigger firms_updated_at before update on public.firms for each row execute function public.set_updated_at();

-- Memberships
create table public.firm_memberships (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  user_id uuid not null,
  role public.firm_role not null default 'staff',
  status public.membership_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (firm_id, user_id)
);
create index firm_memberships_user_idx on public.firm_memberships (user_id, status);
grant select, update, delete on public.firm_memberships to authenticated;
grant all on public.firm_memberships to service_role;
alter table public.firm_memberships enable row level security;
create trigger firm_memberships_updated_at before update on public.firm_memberships for each row execute function public.set_updated_at();

-- Access helpers (security definer avoids recursive RLS)
create or replace function public.is_firm_member(_firm uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.firm_memberships m where m.firm_id = _firm and m.user_id = auth.uid() and m.status = 'active');
$$;
create or replace function public.has_firm_role(_firm uuid, _roles public.firm_role[]) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.firm_memberships m where m.firm_id = _firm and m.user_id = auth.uid() and m.status = 'active' and m.role = any(_roles));
$$;
create or replace function public.shares_firm_with(_user uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.firm_memberships a join public.firm_memberships b on a.firm_id = b.firm_id
    where a.user_id = auth.uid() and a.status = 'active' and b.user_id = _user);
$$;
revoke execute on function public.is_firm_member(uuid), public.has_firm_role(uuid, public.firm_role[]), public.shares_firm_with(uuid) from public, anon;
grant execute on function public.is_firm_member(uuid), public.has_firm_role(uuid, public.firm_role[]), public.shares_firm_with(uuid) to authenticated, service_role;

create policy "Read own or colleague profiles" on public.profiles for select to authenticated using (id = auth.uid() or public.shares_firm_with(id));
create policy "Update own profile" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy "Members read their firm" on public.firms for select to authenticated using (public.is_firm_member(id));
create policy "Owners update their firm" on public.firms for update to authenticated using (public.has_firm_role(id, array['owner']::public.firm_role[])) with check (public.has_firm_role(id, array['owner']::public.firm_role[]));

create policy "Read own memberships and firm roster" on public.firm_memberships for select to authenticated using (user_id = auth.uid() or public.is_firm_member(firm_id));
create policy "Owners change other members" on public.firm_memberships for update to authenticated
  using (public.has_firm_role(firm_id, array['owner']::public.firm_role[]) and user_id <> auth.uid())
  with check (public.has_firm_role(firm_id, array['owner']::public.firm_role[]) and user_id <> auth.uid());
create policy "Owners remove other members" on public.firm_memberships for delete to authenticated
  using (public.has_firm_role(firm_id, array['owner']::public.firm_role[]) and user_id <> auth.uid());

create or replace function public.lock_membership_identity() returns trigger language plpgsql set search_path = public as $$
begin
  if new.firm_id <> old.firm_id or new.user_id <> old.user_id then
    raise exception 'Membership firm and user cannot be changed';
  end if;
  return new;
end; $$;
create trigger firm_memberships_lock before update on public.firm_memberships for each row execute function public.lock_membership_identity();

-- Create a firm (caller becomes owner)
create or replace function public.create_firm(_name text, _contact_email text default null, _phone text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare _id uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  insert into public.firms (name, contact_email, phone) values (trim(_name), nullif(trim(_contact_email),''), nullif(trim(_phone),'')) returning id into _id;
  insert into public.firm_memberships (firm_id, user_id, role, status) values (_id, auth.uid(), 'owner', 'active');
  return _id;
end; $$;

-- Owners add an existing LegalOS user by email
create or replace function public.add_firm_member(_firm uuid, _email text, _role public.firm_role) returns uuid
language plpgsql security definer set search_path = public as $$
declare _user uuid; _id uuid;
begin
  if not public.has_firm_role(_firm, array['owner']::public.firm_role[]) then raise exception 'Only firm owners can add members'; end if;
  select id into _user from auth.users where lower(email) = lower(trim(_email));
  if _user is null then raise exception 'No LegalOS account uses that email. Ask them to register first.'; end if;
  if _user = auth.uid() then raise exception 'You cannot change your own membership'; end if;
  insert into public.firm_memberships (firm_id, user_id, role, status) values (_firm, _user, _role, 'active')
  on conflict (firm_id, user_id) do update set role = excluded.role, status = 'active'
  returning id into _id;
  return _id;
end; $$;
revoke execute on function public.create_firm(text, text, text), public.add_firm_member(uuid, text, public.firm_role) from public, anon;
grant execute on function public.create_firm(text, text, text), public.add_firm_member(uuid, text, public.firm_role) to authenticated;

-- Audit events
create table public.audit_events (
  id bigint generated always as identity primary key,
  firm_id uuid references public.firms(id) on delete cascade,
  actor_id uuid,
  action text not null,
  table_name text,
  record_id text,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);
create index audit_events_firm_idx on public.audit_events (firm_id, created_at desc);
grant select on public.audit_events to authenticated;
grant all on public.audit_events to service_role;
alter table public.audit_events enable row level security;
create policy "Owners read firm audit history" on public.audit_events for select to authenticated using (public.has_firm_role(firm_id, array['owner']::public.firm_role[]));

create or replace function public.write_audit_event() returns trigger language plpgsql security definer set search_path = public as $$
declare _row jsonb; _firm uuid;
begin
  _row := to_jsonb(coalesce(new, old));
  _firm := case when tg_table_name = 'firms' then (_row->>'id')::uuid else (_row->>'firm_id')::uuid end;
  if tg_op = 'DELETE' and tg_table_name = 'firms' then return old; end if;
  insert into public.audit_events (firm_id, actor_id, action, table_name, record_id, old_data, new_data)
  values (_firm, auth.uid(), lower(tg_op), tg_table_name, _row->>'id',
    case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end);
  return coalesce(new, old);
end; $$;

create or replace function public.record_sign_in() returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_events (firm_id, actor_id, action, table_name)
  select m.firm_id, auth.uid(), 'sign_in', 'auth' from public.firm_memberships m where m.user_id = auth.uid() and m.status = 'active';
end; $$;
revoke execute on function public.record_sign_in() from public, anon;
grant execute on function public.record_sign_in() to authenticated;

create trigger audit_firms after insert or update on public.firms for each row execute function public.write_audit_event();
create trigger audit_firm_memberships after insert or update or delete on public.firm_memberships for each row execute function public.write_audit_event();

create or replace function public.lock_firm_id() returns trigger language plpgsql set search_path = public as $$
begin
  if new.firm_id <> old.firm_id then raise exception 'Records cannot move between firms'; end if;
  return new;
end; $$;

-- Core firm-owned tables
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  name text not null, email text, phone text,
  client_type text not null default 'individual',
  status text not null default 'active',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (id, firm_id)
);
create table public.matters (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  client_id uuid,
  reference text, title text not null, practice_area text,
  status text not null default 'new',
  responsible_user_id uuid,
  opened_on date default current_date,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (id, firm_id),
  foreign key (client_id, firm_id) references public.clients(id, firm_id)
);
create table public.enquiries (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  name text not null, email text, phone text, practice_area text, message text,
  status text not null default 'new',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  matter_id uuid,
  name text not null, category text, status text not null default 'draft', storage_path text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  foreign key (matter_id, firm_id) references public.matters(id, firm_id)
);
create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  matter_id uuid,
  number text not null, amount_cents bigint not null default 0 check (amount_cents >= 0),
  currency text not null default 'AUD', status text not null default 'draft', due_on date,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (id, firm_id), unique (firm_id, number),
  foreign key (matter_id, firm_id) references public.matters(id, firm_id)
);
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  invoice_id uuid not null,
  amount_cents bigint not null check (amount_cents > 0),
  method text, paid_on date not null default current_date,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  foreign key (invoice_id, firm_id) references public.invoices(id, firm_id)
);
create table public.communications (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  matter_id uuid, client_id uuid,
  channel text not null default 'email', direction text not null default 'inbound',
  subject text, body text, occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  foreign key (matter_id, firm_id) references public.matters(id, firm_id),
  foreign key (client_id, firm_id) references public.clients(id, firm_id)
);
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  matter_id uuid,
  title text not null, due_at timestamptz, assignee_id uuid,
  completed boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  foreign key (matter_id, firm_id) references public.matters(id, firm_id)
);

create index clients_firm_idx on public.clients (firm_id);
create index matters_firm_idx on public.matters (firm_id); create index matters_client_idx on public.matters (client_id);
create index enquiries_firm_idx on public.enquiries (firm_id);
create index documents_firm_idx on public.documents (firm_id); create index documents_matter_idx on public.documents (matter_id);
create index invoices_firm_idx on public.invoices (firm_id); create index invoices_matter_idx on public.invoices (matter_id);
create index payments_firm_idx on public.payments (firm_id); create index payments_invoice_idx on public.payments (invoice_id);
create index communications_firm_idx on public.communications (firm_id); create index communications_matter_idx on public.communications (matter_id); create index communications_client_idx on public.communications (client_id);
create index tasks_firm_idx on public.tasks (firm_id); create index tasks_matter_idx on public.tasks (matter_id);

grant select, insert, update, delete on public.clients, public.matters, public.enquiries, public.documents, public.invoices, public.payments, public.communications, public.tasks to authenticated;
grant all on public.clients, public.matters, public.enquiries, public.documents, public.invoices, public.payments, public.communications, public.tasks to service_role;

do $$
declare t text;
begin
  foreach t in array array['clients','matters','enquiries','documents','invoices','payments','communications','tasks'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_updated_at', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.lock_firm_id()', t || '_lock_firm', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.write_audit_event()', 'audit_' || t, t);
  end loop;
  -- Operational records: every active member reads and writes; only owners delete
  foreach t in array array['clients','enquiries','documents','communications'] loop
    execute format('create policy "Members read" on public.%I for select to authenticated using (public.is_firm_member(firm_id))', t);
    execute format('create policy "Members create" on public.%I for insert to authenticated with check (public.is_firm_member(firm_id))', t);
    execute format('create policy "Members update" on public.%I for update to authenticated using (public.is_firm_member(firm_id)) with check (public.is_firm_member(firm_id))', t);
    execute format('create policy "Owners delete" on public.%I for delete to authenticated using (public.has_firm_role(firm_id, array[''owner'']::public.firm_role[]))', t);
  end loop;
  -- Tasks: members manage; owners and solicitors delete
  execute 'create policy "Members read" on public.tasks for select to authenticated using (public.is_firm_member(firm_id))';
  execute 'create policy "Members create" on public.tasks for insert to authenticated with check (public.is_firm_member(firm_id))';
  execute 'create policy "Members update" on public.tasks for update to authenticated using (public.is_firm_member(firm_id)) with check (public.is_firm_member(firm_id))';
  execute 'create policy "Owners and solicitors delete" on public.tasks for delete to authenticated using (public.has_firm_role(firm_id, array[''owner'',''solicitor'']::public.firm_role[]))';
  -- Matters: members read; owners and solicitors write; owners delete
  execute 'create policy "Members read" on public.matters for select to authenticated using (public.is_firm_member(firm_id))';
  execute 'create policy "Lawyers create" on public.matters for insert to authenticated with check (public.has_firm_role(firm_id, array[''owner'',''solicitor'']::public.firm_role[]))';
  execute 'create policy "Lawyers update" on public.matters for update to authenticated using (public.has_firm_role(firm_id, array[''owner'',''solicitor'']::public.firm_role[])) with check (public.has_firm_role(firm_id, array[''owner'',''solicitor'']::public.firm_role[]))';
  execute 'create policy "Owners delete" on public.matters for delete to authenticated using (public.has_firm_role(firm_id, array[''owner'']::public.firm_role[]))';
  -- Financial records: hidden from staff
  foreach t in array array['invoices','payments'] loop
    execute format('create policy "Lawyers read" on public.%I for select to authenticated using (public.has_firm_role(firm_id, array[''owner'',''solicitor'']::public.firm_role[]))', t);
    execute format('create policy "Lawyers create" on public.%I for insert to authenticated with check (public.has_firm_role(firm_id, array[''owner'',''solicitor'']::public.firm_role[]))', t);
    execute format('create policy "Lawyers update" on public.%I for update to authenticated using (public.has_firm_role(firm_id, array[''owner'',''solicitor'']::public.firm_role[])) with check (public.has_firm_role(firm_id, array[''owner'',''solicitor'']::public.firm_role[]))', t);
    execute format('create policy "Owners delete" on public.%I for delete to authenticated using (public.has_firm_role(firm_id, array[''owner'']::public.firm_role[]))', t);
  end loop;
end $$;

revoke execute on function public.write_audit_event(), public.handle_new_user() from public, anon, authenticated;
