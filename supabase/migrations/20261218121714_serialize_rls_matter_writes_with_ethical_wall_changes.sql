-- Serialize direct RLS-protected matter writes with concurrent ethical-wall changes.
--
-- RLS predicates alone do not hold a lock on the parent matter for the duration
-- of a write. This trigger takes FOR SHARE on every old/new matter row before
-- the write proceeds and re-checks access after the lock. set_matter_access()
-- takes FOR UPDATE on the same matter row, so restriction changes serialize
-- with direct INSERT/UPDATE/DELETE operations as well as SECURITY DEFINER RPCs.
--
-- When an UPDATE moves a row between matters, lock both matter rows in UUID
-- order to keep concurrent moves deadlock-safe.

create or replace function public.lock_matter_access_for_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_firm_id uuid;
  old_matter_id uuid;
  new_matter_id uuid;
  target_matter_id uuid;
begin
  -- Let a parent matter's FK cascade remove its children after the parent row
  -- has been deleted; ordinary user-initiated deletes still take the lock below.
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then
    return old;
  end if;

  if tg_op = 'DELETE' then
    row_firm_id := old.firm_id;
    old_matter_id := old.matter_id;
  else
    row_firm_id := new.firm_id;
    new_matter_id := new.matter_id;
    if tg_op = 'UPDATE' then
      old_matter_id := old.matter_id;
      if old.firm_id is distinct from new.firm_id then
        raise exception 'A record cannot be moved between firms.' using errcode = '42501';
      end if;
    end if;
  end if;

  if auth.uid() is null or not public.is_firm_member(row_firm_id) then
    raise exception 'Your firm membership is no longer active.' using errcode = '42501';
  end if;

  for target_matter_id in
    select distinct requested.matter_id
    from unnest(array[old_matter_id, new_matter_id]) as requested(matter_id)
    where requested.matter_id is not null
    order by requested.matter_id
  loop
    perform 1
    from public.matters m
    where m.id = target_matter_id
      and m.firm_id = row_firm_id
    for share;

    if not found or not public.can_access_matter(target_matter_id) then
      raise exception 'Matter not found or access is restricted.' using errcode = '42501';
    end if;
  end loop;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function public.lock_matter_access_for_write() from public, anon, authenticated;

-- Run after the existing BEFORE triggers so folder/client/matter validation
-- has normalised the row before its final matter access boundary is locked.
create trigger zz_lock_matter_access_before_write
  before insert or update or delete on public.communications
  for each row execute function public.lock_matter_access_for_write();

create trigger zz_lock_matter_access_before_write
  before insert or update or delete on public.document_folders
  for each row execute function public.lock_matter_access_for_write();

create trigger zz_lock_matter_access_before_write
  before insert or update or delete on public.documents
  for each row execute function public.lock_matter_access_for_write();

create trigger zz_lock_matter_access_before_write
  before insert or update or delete on public.invoices
  for each row execute function public.lock_matter_access_for_write();

create trigger zz_lock_matter_access_before_write
  before insert or update or delete on public.matter_disclosure_items
  for each row execute function public.lock_matter_access_for_write();

create trigger zz_lock_matter_access_before_write
  before insert or update or delete on public.matter_events
  for each row execute function public.lock_matter_access_for_write();

create trigger zz_lock_matter_access_before_write
  before insert on public.matter_evidence_custody_events
  for each row execute function public.lock_matter_access_for_write();

create trigger zz_lock_matter_access_before_write
  before insert or update or delete on public.matter_evidence_items
  for each row execute function public.lock_matter_access_for_write();

create trigger zz_lock_matter_access_before_write
  before insert or update or delete on public.matter_parties
  for each row execute function public.lock_matter_access_for_write();

create trigger zz_lock_matter_access_before_write
  before insert or update or delete on public.matter_time_entries
  for each row execute function public.lock_matter_access_for_write();

create trigger zz_lock_matter_access_before_write
  before insert or update or delete on public.tasks
  for each row execute function public.lock_matter_access_for_write();

comment on function public.lock_matter_access_for_write() is
  'Locks old/new matter rows FOR SHARE and re-checks active membership and ethical-wall access before direct RLS-protected matter writes.';
