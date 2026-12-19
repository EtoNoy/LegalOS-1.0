-- Run with row_security=off and a full-read role on the isolated restore.
-- One statement gives consistent metadata even during a long export.
with inventory as (
  select v.firm_id, v.document_id, v.id version_id, d.current_version_id, v.status,
         v.storage_path path, v.file_size size, v.mime_type content_type,
         v.content_sha256 sha256, v.storage_cleaned_at is not null cleaned,
         o.id is not null present, d.id is not null linked
  from public.document_versions v
  full join (select id, name from storage.objects where bucket_id = 'legal-documents') o
    on o.name = v.storage_path
  left join public.documents d on d.id = v.document_id and d.firm_id = v.firm_id
), report as (
  select 0 position, json_build_object(
    'format', 'legalos-restore-v1',
    'objects', count(*) filter (where present),
    'unlinked', count(*) filter (where not linked),
    'missing_available', count(*) filter (where status = 'available' and not present),
    'invalid_cleanup', count(*) filter (where cleaned and (present or status <> 'failed')),
    'absent_transfers', count(*) filter (where not present and not cleaned and status in ('failed','uploading')),
    'invalid_current', (
      select count(*) from public.documents d
      where d.current_version_id is not null and not exists (
        select 1 from public.document_versions v
        where v.id = d.current_version_id and v.firm_id = d.firm_id
          and v.document_id = d.id and v.status = 'available'
      )
    )
  ) entry from inventory
  union all
  select 1, row_to_json(i) from inventory i where present
)
select entry::text from report order by position;
