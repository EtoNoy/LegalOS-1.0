-- Match the stable, newest-first document activity query, including its
-- deterministic UUID tie-breaker for events sharing the same timestamp.
create index if not exists document_activity_history_stable_idx
  on public.document_activity (firm_id, document_id, created_at desc, id desc);

-- The new index has the old index as a strict prefix and supersedes it.
drop index if exists public.document_activity_history_idx;
