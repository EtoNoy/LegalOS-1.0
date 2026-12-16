-- Support the stable page order used by the Document Centre and folder tree.
-- These indexes complement the trigram indexes used for substring search.
create index if not exists documents_firm_created_id_page_idx
  on public.documents (firm_id, created_at desc, id desc);

create index if not exists document_folders_firm_name_id_page_idx
  on public.document_folders (firm_id, name asc, id asc);
