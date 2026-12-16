-- Persist descriptive metadata collected by the document filing workflow.
alter table public.documents
  add column if not exists description text,
  add column if not exists tags text[] not null default '{}';

create or replace function public.valid_document_tags(_tags text[])
returns boolean
language sql
immutable
set search_path = public
as $$
  select cardinality(_tags) <= 20
    and coalesce((select bool_and(char_length(btrim(value)) between 1 and 40) from unnest(_tags) as item(value)), true);
$$;

alter table public.documents
  add constraint documents_description_length_check
    check (description is null or char_length(description) <= 2000),
  add constraint documents_tags_valid_check
    check (public.valid_document_tags(tags));

create or replace function public.capture_document_details_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  changed_fields jsonb := '[]'::jsonb;
begin
  if old.name is distinct from new.name then changed_fields := changed_fields || jsonb_build_array('name'); end if;
  if old.category is distinct from new.category then changed_fields := changed_fields || jsonb_build_array('category'); end if;
  if old.description is distinct from new.description then changed_fields := changed_fields || jsonb_build_array('description'); end if;
  if old.tags is distinct from new.tags then changed_fields := changed_fields || jsonb_build_array('tags'); end if;
  if old.status is distinct from new.status then changed_fields := changed_fields || jsonb_build_array('status'); end if;
  if old.client_id is distinct from new.client_id then changed_fields := changed_fields || jsonb_build_array('client'); end if;
  if old.matter_id is distinct from new.matter_id then changed_fields := changed_fields || jsonb_build_array('matter'); end if;
  if old.folder_id is distinct from new.folder_id then changed_fields := changed_fields || jsonb_build_array('folder'); end if;
  if jsonb_array_length(changed_fields) > 0 then
    insert into public.document_activity (firm_id, document_id, actor_id, action, details)
    values (new.firm_id, new.id, auth.uid(), 'document_details_updated', jsonb_build_object('changed_fields', changed_fields));
  end if;
  return new;
end;
$$;

drop trigger if exists documents_capture_details_activity on public.documents;
create trigger documents_capture_details_activity
after update of name, category, description, tags, status, client_id, matter_id, folder_id
on public.documents for each row execute function public.capture_document_details_activity();
