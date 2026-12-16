-- 1. Parties on a matter (co-accused, witnesses, complainant, prosecutor, police, experts) so conflict checks can find them.
-- 2. Opt-in public enquiry form that feeds the CRM pipeline without any service-role key.

create table if not exists public.matter_parties (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  matter_id uuid not null,
  name text not null,
  role text not null default 'other',
  notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint matter_parties_role_check check (role in ('co_accused','witness','complainant','prosecutor','police','expert','other')),
  constraint matter_parties_name_length check (char_length(btrim(name)) between 1 and 200),
  constraint matter_parties_notes_length check (notes is null or char_length(notes) <= 2000),
  constraint matter_parties_matter_firm_fk
    foreign key (matter_id, firm_id) references public.matters(id, firm_id) on delete cascade
);
create index if not exists matter_parties_matter_idx on public.matter_parties (firm_id, matter_id);
create index if not exists matter_parties_name_idx on public.matter_parties (firm_id, lower(name));

alter table public.matter_parties enable row level security;
revoke all on public.matter_parties from anon;
grant select, insert, update, delete on public.matter_parties to authenticated;
grant all on public.matter_parties to service_role;

drop trigger if exists matter_parties_updated_at on public.matter_parties;
create trigger matter_parties_updated_at before update on public.matter_parties for each row execute function public.set_updated_at();
drop trigger if exists matter_parties_lock_firm on public.matter_parties;
create trigger matter_parties_lock_firm before update on public.matter_parties for each row execute function public.lock_firm_id();
drop trigger if exists audit_matter_parties on public.matter_parties;
create trigger audit_matter_parties after insert or update or delete on public.matter_parties for each row execute function public.write_audit_event();

drop policy if exists "Members read" on public.matter_parties;
create policy "Members read" on public.matter_parties for select to authenticated using (public.is_firm_member(firm_id));
drop policy if exists "Members create" on public.matter_parties;
create policy "Members create" on public.matter_parties for insert to authenticated with check (public.is_firm_member(firm_id));
drop policy if exists "Members update" on public.matter_parties;
create policy "Members update" on public.matter_parties for update to authenticated using (public.is_firm_member(firm_id)) with check (public.is_firm_member(firm_id));
drop policy if exists "Lawyers delete" on public.matter_parties;
create policy "Lawyers delete" on public.matter_parties for delete to authenticated using (public.has_firm_role(firm_id, array['owner','solicitor']::public.firm_role[]));
drop policy if exists "Matter party ethical wall" on public.matter_parties;
create policy "Matter party ethical wall" on public.matter_parties as restrictive for all to authenticated
  using (public.can_access_matter(matter_id)) with check (public.can_access_matter(matter_id));

-- Public enquiry form -------------------------------------------------------

alter table public.firms add column if not exists public_intake_enabled boolean not null default false;

-- Shows the public form which firm it belongs to. Returns nothing unless the owner has switched the form on.
create or replace function public.public_intake_firm(_firm uuid)
returns table (name text, phone text)
language sql stable security definer set search_path = public
as $$
  select f.name, f.phone from public.firms f where f.id = _firm and f.public_intake_enabled;
$$;

create or replace function public.submit_public_enquiry(
  _firm uuid, _name text, _email text, _phone text, _message text,
  _urgent boolean default false, _website text default null
)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare
  _clean_name text := btrim(coalesce(_name, ''));
  _clean_email text := nullif(btrim(coalesce(_email, '')), '');
  _clean_phone text := nullif(btrim(coalesce(_phone, '')), '');
  _clean_message text := nullif(btrim(coalesce(_message, '')), '');
  _pipeline uuid;
  _stage uuid;
begin
  -- Hidden "website" field: real people leave it empty. Pretend success so bots learn nothing.
  if coalesce(_website, '') <> '' then return true; end if;

  if char_length(_clean_name) < 2 or char_length(_clean_name) > 200 then raise exception 'Please enter your name.'; end if;
  if _clean_email is null and _clean_phone is null then raise exception 'Please enter a phone number or an email so we can reach you.'; end if;
  if _clean_email is not null and (char_length(_clean_email) > 254 or _clean_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then raise exception 'Please enter a valid email address.'; end if;
  if _clean_phone is not null and (char_length(_clean_phone) > 40 or _clean_phone !~ '^[0-9+()\-\s.]{6,40}$') then raise exception 'Please enter a valid phone number.'; end if;
  if char_length(coalesce(_clean_message, '')) > 4000 then raise exception 'Please keep your message under 4000 characters.'; end if;

  if not exists (select 1 from public.firms f where f.id = _firm and f.public_intake_enabled) then
    raise exception 'This enquiry form is not available.';
  end if;

  if (select count(*) from public.enquiries e where e.firm_id = _firm and e.lead_source = 'website' and e.created_at > now() - interval '1 hour') >= 20 then
    raise exception 'We are receiving a lot of enquiries right now. Please phone the office instead.';
  end if;

  -- Same person submitting again within 10 minutes: accept quietly without creating a duplicate.
  if exists (
    select 1 from public.enquiries e
    where e.firm_id = _firm and e.lead_source = 'website' and e.created_at > now() - interval '10 minutes'
      and ((_clean_email is not null and lower(e.email) = lower(_clean_email)) or (_clean_phone is not null and e.phone = _clean_phone))
  ) then return true; end if;

  select p.id into _pipeline from public.crm_pipelines p where p.firm_id = _firm and p.is_active order by p.is_default desc, p.name limit 1;
  if _pipeline is null then raise exception 'This enquiry form is not available.'; end if;
  select s.id into _stage from public.crm_pipeline_stages s where s.firm_id = _firm and s.pipeline_id = _pipeline and s.is_entry_stage limit 1;
  if _stage is null then raise exception 'This enquiry form is not available.'; end if;

  insert into public.enquiries (firm_id, name, email, phone, message, status, lead_source, urgency, pipeline_id, pipeline_stage_id)
  values (_firm, _clean_name, _clean_email, _clean_phone, _clean_message, 'new', 'website', case when _urgent then 'urgent' else 'normal' end, _pipeline, _stage);
  return true;
end;
$$;

revoke all on function public.public_intake_firm(uuid) from public;
revoke all on function public.submit_public_enquiry(uuid, text, text, text, text, boolean, text) from public;
grant execute on function public.public_intake_firm(uuid) to anon, authenticated;
grant execute on function public.submit_public_enquiry(uuid, text, text, text, text, boolean, text) to anon, authenticated;
