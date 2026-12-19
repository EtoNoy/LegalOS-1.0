-- The folder write guard needs an active member. An AFTER INSERT trigger
-- on firms runs before create_firm can establish that membership.
drop trigger firms_seed_document_folders on public.firms;
drop function public.seed_firm_document_folders();

create or replace function public.create_firm(
  _name text, _contact_email text default null, _phone text default null
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  founder uuid := auth.uid();
  created_firm uuid;
begin
  if founder is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  insert into public.firms (name, contact_email, phone)
  values (trim(_name), nullif(trim(_contact_email), ''), nullif(trim(_phone), ''))
  returning id into created_firm;

  insert into public.firm_memberships (firm_id, user_id, role, status)
  values (created_firm, founder, 'owner', 'active');

  insert into public.document_folders (firm_id, name, scope)
  select created_firm, folder, 'firm'
  from unnest(array['Correspondence','Court documents','Drafts','Evidence',
                    'Financial','Identification','Other']) as defaults(folder);
  return created_firm;
end;
$$;
revoke all on function public.create_firm(text,text,text) from public, anon;
grant execute on function public.create_firm(text,text,text) to authenticated;
