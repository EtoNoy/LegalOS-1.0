-- Minimal Supabase contracts in a disposable PostgreSQL cluster only.
create role authenticator;
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create schema storage;
create schema extensions;
grant usage on schema auth, storage, extensions to anon, authenticated;
create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as
$$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create table storage.buckets(id text primary key, name text, public boolean,
 file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),
 bucket_id text references storage.buckets, name text, metadata jsonb, unique(bucket_id,name));
alter table storage.objects enable row level security;
grant select, insert, update, delete on storage.objects to authenticated;
create function storage.foldername(text) returns text[] language sql immutable as
$$ select (string_to_array($1,'/'))[1:-1 + cardinality(string_to_array($1,'/'))] $$;
create function storage.operation() returns text language sql stable as
$$ select nullif(current_setting('storage.operation',true),'') $$;
create function storage.allow_any_operation(expected_operations text[])
returns boolean language sql stable as $$
  with current_operation as (
    select storage.operation() as raw_operation
  ),
  normalized as (
    select case
      when raw_operation like 'storage.%' then substr(raw_operation,9)
      else raw_operation
    end as current_operation
    from current_operation
  )
  select exists (
    select 1
    from normalized n
    cross join lateral unnest(expected_operations) as e(operation)
    where e.operation is not null
      and e.operation <> ''
      and n.current_operation = case
        when e.operation like 'storage.%' then substr(e.operation,9)
        else e.operation
      end
  );
$$;
set search_path = public, extensions;
