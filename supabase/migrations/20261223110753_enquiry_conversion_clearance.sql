-- Guard both direct links and the final update of the atomic conversion RPC.
-- Existing links can be retried or edited without retroactive changes.
create function private.enforce_enquiry_clearance()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.conflict_check_status is distinct from 'clear' and (
    (new.status = 'converted' and (tg_op = 'INSERT' or old.status is distinct from new.status))
    or (new.client_id is not null and (tg_op = 'INSERT' or old.client_id is distinct from new.client_id))
  ) then
    raise exception 'Clear the conflict check before converting this enquiry.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.enforce_enquiry_clearance() from public, anon, authenticated;
create trigger enquiries_require_clearance before insert or update on public.enquiries
for each row execute function private.enforce_enquiry_clearance();
