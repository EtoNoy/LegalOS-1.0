-- Matter-level time recording. This is a work log, not a rate engine or invoice ledger.
create table if not exists public.matter_time_entries (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  matter_id uuid not null,
  user_id uuid not null references auth.users(id),
  description text not null check (char_length(btrim(description)) between 1 and 1000),
  duration_minutes integer not null check (duration_minutes between 1 and 1440),
  work_date date not null default current_date,
  billable boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint matter_time_entries_matter_firm_fk
    foreign key (matter_id, firm_id) references public.matters(id, firm_id) on delete cascade
);

create index if not exists matter_time_entries_history_idx
  on public.matter_time_entries (firm_id, matter_id, work_date desc, created_at desc, id desc);
create index if not exists matter_time_entries_user_idx
  on public.matter_time_entries (firm_id, user_id, work_date desc);

alter table public.matter_time_entries enable row level security;
revoke all on public.matter_time_entries from anon;
grant select, insert, update, delete on public.matter_time_entries to authenticated;
grant all on public.matter_time_entries to service_role;

drop trigger if exists matter_time_entries_updated_at on public.matter_time_entries;
create trigger matter_time_entries_updated_at before update on public.matter_time_entries
  for each row execute function public.set_updated_at();
drop trigger if exists matter_time_entries_lock_firm on public.matter_time_entries;
create trigger matter_time_entries_lock_firm before update on public.matter_time_entries
  for each row execute function public.lock_firm_id();
create or replace function public.validate_matter_time_entry_date()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.work_date > (now() at time zone 'Australia/Sydney')::date then
    raise exception 'Time entries cannot be dated in the future.';
  end if;
  return new;
end;
$$;
revoke execute on function public.validate_matter_time_entry_date() from public, anon, authenticated;

drop trigger if exists matter_time_entries_validate_date on public.matter_time_entries;
create trigger matter_time_entries_validate_date
  before insert or update of work_date on public.matter_time_entries
  for each row execute function public.validate_matter_time_entry_date();

create or replace function public.capture_matter_time_entry_activity()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  entry_firm_id uuid;
  entry_id uuid;
  old_snapshot jsonb := null;
  new_snapshot jsonb := null;
begin
  if tg_op = 'DELETE' then
    entry_firm_id := old.firm_id;
    entry_id := old.id;
    old_snapshot := jsonb_build_object(
      'matter_id', old.matter_id, 'user_id', old.user_id,
      'duration_minutes', old.duration_minutes, 'work_date', old.work_date,
      'billable', old.billable
    );
  else
    entry_firm_id := new.firm_id;
    entry_id := new.id;
    if tg_op = 'UPDATE' then
      old_snapshot := jsonb_build_object(
        'matter_id', old.matter_id, 'user_id', old.user_id,
        'duration_minutes', old.duration_minutes, 'work_date', old.work_date,
        'billable', old.billable
      );
    end if;
  end if;

  if tg_op <> 'DELETE' then
    new_snapshot := jsonb_build_object(
      'matter_id', new.matter_id, 'user_id', new.user_id,
      'duration_minutes', new.duration_minutes, 'work_date', new.work_date,
      'billable', new.billable,
      'description_changed', case when tg_op = 'UPDATE' then old.description is distinct from new.description else false end
    );
  end if;

  insert into public.audit_events (
    firm_id, actor_id, action, table_name, record_id, old_data, new_data
  ) values (
    entry_firm_id, auth.uid(), lower(tg_op), 'matter_time_entries',
    entry_id::text, old_snapshot, new_snapshot
  );

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke execute on function public.capture_matter_time_entry_activity() from public, anon, authenticated;

drop trigger if exists audit_matter_time_entries on public.matter_time_entries;
create trigger audit_matter_time_entries after insert or update or delete on public.matter_time_entries
  for each row execute function public.capture_matter_time_entry_activity();

drop policy if exists "Members read accessible matter time" on public.matter_time_entries;
create policy "Members read accessible matter time"
  on public.matter_time_entries for select to authenticated
  using (public.is_firm_member(firm_id) and public.can_access_matter(matter_id));

drop policy if exists "Members record own matter time" on public.matter_time_entries;
create policy "Members record own matter time"
  on public.matter_time_entries for insert to authenticated
  with check (
    public.is_firm_member(firm_id)
    and user_id = auth.uid()
    and public.can_access_matter(matter_id)
  );

drop policy if exists "Members update own or lawyers manage matter time" on public.matter_time_entries;
create policy "Members update own or lawyers manage matter time"
  on public.matter_time_entries for update to authenticated
  using (
    public.can_access_matter(matter_id)
    and (user_id = auth.uid() or public.has_firm_role(firm_id, array['owner','solicitor']::public.firm_role[]))
  )
  with check (
    public.can_access_matter(matter_id)
    and (user_id = auth.uid() or public.has_firm_role(firm_id, array['owner','solicitor']::public.firm_role[]))
  );

drop policy if exists "Members delete own or lawyers manage matter time" on public.matter_time_entries;
create policy "Members delete own or lawyers manage matter time"
  on public.matter_time_entries for delete to authenticated
  using (
    public.can_access_matter(matter_id)
    and (user_id = auth.uid() or public.has_firm_role(firm_id, array['owner','solicitor']::public.firm_role[]))
  );

create or replace function public.get_matter_time_entries(_firm_id uuid, _matter_ids uuid[])
returns jsonb
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select coalesce(
    jsonb_agg(to_jsonb(t) order by t.work_date desc, t.created_at desc, t.id desc),
    '[]'::jsonb
  )
  from public.matter_time_entries t
  where t.firm_id = _firm_id
    and t.matter_id = any(coalesce(_matter_ids, '{}'::uuid[]))
    and public.is_firm_member(_firm_id)
    and public.can_access_matter(t.matter_id);
$$;

create or replace function public.record_matter_time_entry(
  _firm_id uuid,
  _matter_id uuid,
  _description text,
  _duration_minutes integer,
  _work_date date,
  _billable boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  entry public.matter_time_entries%rowtype;
begin
  if auth.uid() is null or not public.is_firm_member(_firm_id) then
    raise exception 'Your firm membership is no longer active.';
  end if;
  if not public.can_access_matter(_matter_id) then
    raise exception 'Matter not found or access is restricted.';
  end if;
  if not exists (select 1 from public.matters where id = _matter_id and firm_id = _firm_id) then
    raise exception 'Matter not found in this firm.';
  end if;
  if _description is null or char_length(btrim(_description)) not between 1 and 1000 then
    raise exception 'Enter a description of between 1 and 1000 characters.';
  end if;
  if _duration_minutes is null or _duration_minutes not between 1 and 1440 then
    raise exception 'Time must be between 1 minute and 24 hours.';
  end if;
  if _work_date is null or _work_date > (now() at time zone 'Australia/Sydney')::date then
    raise exception 'Time entries cannot be dated in the future.';
  end if;

  insert into public.matter_time_entries (
    firm_id, matter_id, user_id, description, duration_minutes, work_date, billable
  ) values (
    _firm_id, _matter_id, auth.uid(), btrim(_description),
    _duration_minutes, _work_date, coalesce(_billable, true)
  ) returning * into entry;

  return to_jsonb(entry);
end;
$$;

revoke execute on function public.get_matter_time_entries(uuid, uuid[]) from public, anon;
grant execute on function public.get_matter_time_entries(uuid, uuid[]) to authenticated;
revoke execute on function public.record_matter_time_entry(uuid, uuid, text, integer, date, boolean) from public, anon;
grant execute on function public.record_matter_time_entry(uuid, uuid, text, integer, date, boolean) to authenticated;

comment on table public.matter_time_entries is 'Matter-scoped work logs. Billable flags are recorded, but rates, invoicing and trust accounting are separate workflows.';
