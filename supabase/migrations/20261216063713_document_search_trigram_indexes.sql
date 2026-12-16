-- Accelerate the substring searches used by search_firm_documents.
-- pg_trgm supports ILIKE patterns with leading and trailing wildcards.
create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

-- Include both common Supabase extension placement and the default public
-- schema when resolving the extension's operator class.
set search_path = public, extensions;

create index if not exists documents_name_search_trgm_idx
  on public.documents using gin (name gin_trgm_ops);

create index if not exists documents_description_search_trgm_idx
  on public.documents using gin ((coalesce(description, '')) gin_trgm_ops);

create index if not exists documents_category_search_trgm_idx
  on public.documents using gin ((coalesce(category, '')) gin_trgm_ops);

create index if not exists clients_name_search_trgm_idx
  on public.clients using gin (name gin_trgm_ops);

create index if not exists matters_title_search_trgm_idx
  on public.matters using gin (title gin_trgm_ops);

create index if not exists matters_reference_search_trgm_idx
  on public.matters using gin ((coalesce(reference, '')) gin_trgm_ops);

create index if not exists document_folders_name_search_trgm_idx
  on public.document_folders using gin (name gin_trgm_ops);

reset search_path;
