-- Firm-level client contacts and a non-destructive duplicate review.
create table public.crm_client_contacts (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null,
  client_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 200),
  relationship text not null check (length(btrim(relationship)) between 1 and 120),
  email text check (length(email)<=254),
  phone text check (length(phone)<=50),
  notes text check (length(notes)<=2000),
  is_primary boolean not null default false,
  archived_at timestamptz,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key(client_id,firm_id) references public.clients(id,firm_id) on delete cascade,
  check (not is_primary or archived_at is null)
);
create index crm_client_contacts_client_idx on public.crm_client_contacts(firm_id,client_id,archived_at);
create unique index crm_client_contacts_one_primary on public.crm_client_contacts(firm_id,client_id) where is_primary;
alter table public.crm_client_contacts enable row level security;
revoke all on public.crm_client_contacts from public,anon,authenticated;
grant select on public.crm_client_contacts to authenticated;
grant insert(firm_id,client_id,name,relationship,email,phone,notes,is_primary,archived_at) on public.crm_client_contacts to authenticated;
grant update(name,relationship,email,phone,notes,is_primary,archived_at) on public.crm_client_contacts to authenticated;
create policy crm_client_contacts_member_read on public.crm_client_contacts for select to authenticated
  using (public.is_firm_member(firm_id));
create policy crm_client_contacts_member_create on public.crm_client_contacts for insert to authenticated
  with check (public.is_firm_member(firm_id) and created_by=(select auth.uid()));
create policy crm_client_contacts_member_update on public.crm_client_contacts for update to authenticated
  using (public.is_firm_member(firm_id)) with check (public.is_firm_member(firm_id));
create trigger crm_client_contacts_updated before update on public.crm_client_contacts
for each row execute function public.set_updated_at();
create trigger audit_crm_client_contacts after insert or update or delete on public.crm_client_contacts
for each row execute function public.write_audit_event();

create function public.save_crm_client_contact(
  _firm_id uuid,_client_id uuid,_id uuid,_name text,_relationship text,_email text,_phone text,_notes text,
  _is_primary boolean,_archived boolean,_expected_updated_at timestamptz
) returns uuid language plpgsql security invoker set search_path='' as $fn$
declare current_row public.crm_client_contacts%rowtype; result uuid;
begin
  if not coalesce(public.is_firm_member(_firm_id),false) then raise exception 'Active firm membership required.' using errcode='42501';end if;
  if not exists(select 1 from public.clients where id=_client_id and firm_id=_firm_id) then raise exception 'Client not found in this firm.';end if;
  if _is_primary is null or _archived is null or (_is_primary and _archived) then raise exception 'An archived contact cannot be primary.';end if;
  if nullif(btrim(_name),'') is null or nullif(btrim(_relationship),'') is null then raise exception 'Enter a contact name and relationship.';end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(_firm_id::text||':'||_client_id::text,10377));
  if _id is not null then
    select * into current_row from public.crm_client_contacts where id=_id and firm_id=_firm_id and client_id=_client_id for update;
    if not found then raise exception 'Contact not found in this client.';end if;
    if _expected_updated_at is null or current_row.updated_at is distinct from _expected_updated_at then
      raise exception 'This contact changed. Refresh and reopen before saving.';
    end if;
  end if;
  if _is_primary then
    update public.crm_client_contacts set is_primary=false where firm_id=_firm_id and client_id=_client_id and is_primary and id is distinct from _id;
  end if;
  if _id is null then
    insert into public.crm_client_contacts(firm_id,client_id,name,relationship,email,phone,notes,is_primary,archived_at)
      values(_firm_id,_client_id,btrim(_name),btrim(_relationship),nullif(btrim(_email),''),nullif(btrim(_phone),''),nullif(btrim(_notes),''),_is_primary,case when _archived then now() else null end)
      returning id into result;
  else
    update public.crm_client_contacts set name=btrim(_name),relationship=btrim(_relationship),email=nullif(btrim(_email),''),
      phone=nullif(btrim(_phone),''),notes=nullif(btrim(_notes),''),is_primary=_is_primary,
      archived_at=case when _archived then coalesce(current_row.archived_at,now()) else null end
      where firm_id=_firm_id and client_id=_client_id and id=_id returning id into result;
  end if;
  return result;
end $fn$;
revoke all on function public.save_crm_client_contact(uuid,uuid,uuid,text,text,text,text,text,boolean,boolean,timestamptz) from public,anon;
grant execute on function public.save_crm_client_contact(uuid,uuid,uuid,text,text,text,text,text,boolean,boolean,timestamptz) to authenticated;

create function public.crm_client_duplicate_groups(_firm_id uuid,_offset integer,_limit integer)
returns jsonb language plpgsql stable security invoker set search_path='' as $fn$
declare result jsonb;
begin
  if not coalesce(public.is_firm_member(_firm_id),false) then raise exception 'Active firm membership required.' using errcode='42501';end if;
  if _offset is null or _offset not between 0 and 10000000 or _limit is null or _limit not between 1 and 50 then raise exception 'Invalid duplicate review page.';end if;
  with contacts as materialized (
    select id,name,status,client_type,email,phone,created_at,
      lower(btrim(email)) email_key, regexp_replace(coalesce(phone,''),'[^0-9]','','g') phone_key
    from public.clients where firm_id=_firm_id
  ), keys as (
    select id,'email'::text as kind,email_key as key from contacts where email_key like '%@%'
    union all
    select id,'phone',phone_key from contacts where length(phone_key)>=7
  ), grouped as (
    select kind,key,count(*) as total from keys group by kind,key having count(*)>1
  ), page as (
    select * from grouped order by total desc,kind,key offset _offset limit _limit
  )
  select jsonb_build_object('total',(select count(*) from grouped),'offset',_offset,'groups',coalesce((
    select jsonb_agg(jsonb_build_object('kind',p.kind,'key',p.key,'total',p.total,'clients',(
      select jsonb_agg(to_jsonb(c) - 'email_key' - 'phone_key' order by c.created_at,c.id) from (
        select c.* from contacts c join keys k on k.id=c.id where k.kind=p.kind and k.key=p.key order by c.created_at,c.id limit 12
      ) c
    )) order by p.total desc,p.kind,p.key) from page p
  ),'[]')) into result;
  return result;
end $fn$;
revoke all on function public.crm_client_duplicate_groups(uuid,integer,integer) from public,anon;
grant execute on function public.crm_client_duplicate_groups(uuid,integer,integer) to authenticated;
