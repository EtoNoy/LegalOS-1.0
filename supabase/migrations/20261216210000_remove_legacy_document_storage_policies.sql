-- Remove permissive policies left behind by the earlier immutable-version
-- migration. PostgreSQL combines permissive policies with OR, so merely adding
-- the newer policy names does not tighten access while legacy policies remain.
drop policy if exists "Firm members can read private legal document versions" on storage.objects;
drop policy if exists "Firm members can upload private legal document versions" on storage.objects;
drop policy if exists "Firm members can delete failed private legal document versions" on storage.objects;

-- Reassert the intended version-aware policy set. The current policy definitions
-- were installed by 20261216200000; this migration removes only obsolete names.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Firm members can read private legal documents'
  ) then
    raise exception 'Expected version-aware document storage read policy is missing.';
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Firm members can upload private legal documents'
  ) then
    raise exception 'Expected version-aware document storage upload policy is missing.';
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Firm members can replace private legal documents'
  ) then
    raise exception 'Expected version-aware document storage update policy is missing.';
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Firm members can delete private legal documents'
  ) then
    raise exception 'Expected version-aware document storage delete policy is missing.';
  end if;
end;
$$;
