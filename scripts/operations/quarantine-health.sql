-- Administrator-only operational counts. No identifiers, paths, or contents.
-- A zero backlog does not prove that a scanner is running.
with jobs as (
  select i.browser, i.state, i.due, i.attempts, i.checked,
    v.status as version_status, v.content_sha256 is not null as has_checksum,
    o.id is not null as has_object, o.id is not distinct from i.object_id as same_object,
    v.content_sha256 is not distinct from i.digest as same_digest
  from private.intake i
  join public.document_versions v on v.id=i.version and v.firm_id=i.firm
  left join storage.objects o on o.bucket_id='legal-documents' and o.name=v.storage_path
  where v.storage_cleaned_at is null and v.status in ('uploading','available')
), health as (
  select browser, checked,
    case
      when version_status='available' and
        (state<>'clean' or not has_checksum or not has_object or not same_object or not same_digest)
        then 'investigate_release'
      when version_status='available' then 'released'
      when state in ('infected','mismatch') then 'blocked'
      when state='error' and attempts>=3 then 'exhausted'
      when state='scanning' and due<=now() and attempts>=3 then 'exhausted'
      when not has_checksum or not has_object then 'incomplete_upload'
      when not same_digest or (state='clean' and not same_object) then 'integrity_review'
      when state='clean' then 'awaiting_uploader_release'
      when state='scanning' and due>now() then 'scanning'
      when due>now() then 'retry_delay'
      when due<now()-interval '10 minutes' then 'overdue'
      else 'queued'
    end as stage
  from jobs
)
select (select count(*) from private.quarantine_firms) as enrolled_firms,
  count(*) filter (where browser) as browser_versions,
  count(*) filter (where not browser) as managed_versions,
  max(checked) as last_verdict,
  coalesce((select jsonb_object_agg(stage,n) from
    (select stage,count(*) as n from health group by stage) totals),'{}'::jsonb) as stages
from health;
