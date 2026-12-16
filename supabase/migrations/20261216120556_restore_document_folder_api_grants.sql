-- Document folders are intentionally managed directly through authenticated CRUD
-- endpoints; their permissive membership policies and restrictive matter ethical wall
-- remain the authorization boundary.
grant select, insert, update, delete on public.document_folders to authenticated;
