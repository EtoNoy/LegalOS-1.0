-- Remove the broad permissive Storage policy for the only bucket in this
-- project. PostgreSQL ORs permissive policies, so the previous ALL policy
-- allowed any matter-authorised firm member to read pending/failed objects
-- and bypassed uploader/status checks on object writes and deletes.
--
-- The bucket's command-specific policies already provide the required rules:
-- SELECT only for available versions, INSERT/UPDATE only for the uploader's
-- pending version, and DELETE only for the uploader's failed version.
drop policy if exists "Private legal storage ethical wall" on storage.objects;
