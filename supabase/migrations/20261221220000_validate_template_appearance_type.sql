-- A preparation template must target the same kind of court event it is applied to.
-- The guard is attached to the application record written last by the apply RPC.
-- If it fails, PostgreSQL rolls back the entire transaction, including inserted requirements.

create or replace function private.validate_firm_requirement_template_application_appearance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  template_appearance text;
  event_appearance text;
begin
  select
    case lower(btrim(t.appearance_type))
      when 'bail application' then 'bail'
      when 'filing deadline' then 'filing_deadline'
      when 'disclosure due' then 'disclosure_due'
      else lower(btrim(t.appearance_type))
    end,
    e.kind
  into template_appearance, event_appearance
  from public.firm_requirement_templates t
  join public.matter_events e
    on e.id = new.matter_event_id
    and e.matter_id = new.matter_id
    and e.firm_id = new.firm_id
  where t.id = new.template_id
    and t.firm_id = new.firm_id;

  if not found then
    raise exception 'The template and court appearance must belong to the same firm and matter.'
      using errcode = '23503';
  end if;

  if template_appearance is distinct from event_appearance then
    raise exception 'This preparation template is for a different court appearance type.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function private.validate_firm_requirement_template_application_appearance()
  from public, anon, authenticated;

drop trigger if exists firm_requirement_template_applications_appearance_check
  on public.firm_requirement_template_applications;

create trigger firm_requirement_template_applications_appearance_check
  before insert on public.firm_requirement_template_applications
  for each row
  execute function private.validate_firm_requirement_template_application_appearance();

comment on function private.validate_firm_requirement_template_application_appearance() is
  'Rejects firm workflow template applications whose appearance type differs from the selected matter event; a rejection rolls back all generated requirements.';
