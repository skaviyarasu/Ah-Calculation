-- Supabase objects the public schema depends on, recreated in Atlas's throwaway
-- dev database (plain postgres:17). Stubs only: on Supabase these already exist
-- and Atlas never manages them. Add an object here when the schema starts
-- referencing something new from auth, storage, or extensions.

-- Roles that RLS policies and grants name.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;

-- auth: the users table (columns the schema reads) and the JWT helpers.
CREATE SCHEMA auth;
CREATE TABLE auth.users (
  id                 uuid PRIMARY KEY,
  email              varchar(255),
  raw_user_meta_data jsonb,
  raw_app_meta_data  jsonb,
  last_sign_in_at    timestamptz,
  created_at         timestamptz,
  updated_at         timestamptz
);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.role', true), '')::text
$$;

-- extensions: Supabase installs pgcrypto here (cell_grouping_key_hash uses extensions.digest).
CREATE SCHEMA extensions;
CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
