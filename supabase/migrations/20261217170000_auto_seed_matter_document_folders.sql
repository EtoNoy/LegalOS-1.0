-- Apply the firm's matter folder template automatically when a new matter is opened.
create or replace function public.seed_matter_document_folders()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  folder_template text;
  folder_name text;
begin
  select coalesce(fs.documents ->> 'folderTemplate', '') into folder_template
  from public.firm_settings fs where fs.firm_id = new.firm_id;
  for folder_name in
    select distinct on (lower(trim(line))) trim(line)
    from pg_catalog.regexp_split_to_table(coalesce(folder_template, ''), E'\n') as line
    where length(trim(line)) between 1 and 120
    order by lower(trim(line)), trim(line)
  loop
    insert into public.document_folders(firm_id, name, scope, client_id, matter_id)
    values (new.firm_id, folder_name, 'matter', new.client_id, new.id)
    on conflict do nothing;
  end loop;
  return new;
end;
$$;
revoke all on function public.seed_matter_document_folders() from public, anon, authenticated;
create trigger matters_seed_document_folders
after insert on public.matters
for each row execute function public.seed_matter_document_folders();
comment on function public.seed_matter_document_folders() is
  'Creates the configured firm matter folder template for new matters; existing matters can apply missing folders from the Documents workspace.';

-- Keep folder hierarchy changes visible in the firm's audit history.
create trigger document_folders_audit
after insert or update or delete on public.document_folders
for each row execute function public.write_audit_event();
