-- Speed up version-history retrieval for large firm document libraries.
-- The UI requests one document's versions in descending version order.
create index if not exists document_versions_firm_document_version_idx
  on public.document_versions (firm_id, document_id, version_number desc);
