-- APEX: Supabase's roles in a throwaway postgres:15, for tools/sql/challenge.test.sql. Never run this on Supabase (it has them).
-- It runs first, before supabase/schema.sql: the browser's roles anon and authenticated and the server's service_role (which RLS
-- does not stop), with the grants Supabase gives every new table and function in public. So the objects made after this get
-- Supabase's grants, and the test's checks of the revokes and of RLS prove something.

do $$
begin
  if not exists (select 1 from pg_roles r where r.rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles r where r.rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles r where r.rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;

grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
