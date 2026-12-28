-- KAN-256 behaviour test: admin_user_usage lists every record pointing to a user (empty = may be deleted) and
-- admin_disabled_users lists users disabled in Admin Studio; both for administrators only.
-- Run on a scratch database after all migrations:
--   (echo "BEGIN; SET LOCAL vs_test.scratch = 'yes';"; cat this file; echo ROLLBACK) | psql -At -q -v ON_ERROR_STOP=1   -> every line PASS
-- SCRATCH DATABASE ONLY. Never run it on hosted Supabase.
DO $$ BEGIN IF current_setting('vs_test.scratch', true) IS DISTINCT FROM 'yes' THEN
  RAISE EXCEPTION 'Test for a scratch database only: not run, nothing was changed. Never run tests on hosted Supabase.';
END IF; END $$;
SET client_min_messages = warning;

CREATE FUNCTION pg_temp.ok(label text, cond boolean) RETURNS text LANGUAGE sql AS $$ SELECT CASE WHEN cond THEN 'PASS ' ELSE 'FAIL ' END || label $$;
CREATE FUNCTION pg_temp.error_of(stmt text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE stmt;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RETURN SQLERRM;
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.ok(text, boolean), pg_temp.error_of(text) TO authenticated;

INSERT INTO auth.users (id, raw_user_meta_data, raw_app_meta_data) VALUES
  ('00000000-0000-0000-0000-0000000256a1', '{"full_name": "Admin"}', '{}'),
  ('00000000-0000-0000-0000-0000000256b1', '{"full_name": "Used"}', '{}'),
  ('00000000-0000-0000-0000-0000000256c1', '{"full_name": "Unused"}', '{}'),
  ('00000000-0000-0000-0000-0000000256d1', '{"full_name": "Gone"}', '{"disabled_at": "2026-12-28T06:00:00Z", "disabled_roles": ["sales", "production"]}');
INSERT INTO user_roles (user_id, role, assigned_by) VALUES
  ('00000000-0000-0000-0000-0000000256a1', 'admin', NULL),
  ('00000000-0000-0000-0000-0000000256b1', 'production', '00000000-0000-0000-0000-0000000256a1'),
  ('00000000-0000-0000-0000-0000000256c1', 'sales', '00000000-0000-0000-0000-0000000256a1');
INSERT INTO sp_packs (id, chemistry, voltage_v, capacity_ah) VALUES ('40000000-0000-0000-0000-000000000256', 'LFP', 51.2, 100.0) ON CONFLICT DO NOTHING;
INSERT INTO mf_work_orders (id, number, kind, promised_on, original_promised_on, created_by)
VALUES ('50000000-0000-0000-0000-000000000256', 'WO-T256-0001', 'stock', current_date + 3, current_date + 3, '00000000-0000-0000-0000-0000000256b1');

GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT SELECT ON auth.users TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
SET ROLE authenticated;

SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000256a1', false);
SELECT pg_temp.ok('a user with a work order is in use',
  (SELECT string_agg(record || '=' || n, ',') FROM admin_user_usage('00000000-0000-0000-0000-0000000256b1')) = 'mf_work_orders.created_by=1');
SELECT pg_temp.ok('own roles and branches do not count: the unused account has nothing',
  NOT EXISTS (SELECT 1 FROM admin_user_usage('00000000-0000-0000-0000-0000000256c1')));
SELECT pg_temp.ok('roles the admin assigned count for the admin',
  EXISTS (SELECT 1 FROM admin_user_usage('00000000-0000-0000-0000-0000000256a1') WHERE record = 'user_roles.assigned_by' AND n = 2));
SELECT pg_temp.ok('disabled users listed with their kept roles',
  (SELECT count(*) FROM admin_disabled_users()) = 1
  AND (SELECT user_id = '00000000-0000-0000-0000-0000000256d1' AND disabled_roles = ARRAY['sales', 'production'] AND disabled_at IS NOT NULL FROM admin_disabled_users()));

SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000256b1', false);
SELECT pg_temp.ok('a non-admin cannot see usage',
  pg_temp.error_of($q$SELECT * FROM admin_user_usage('00000000-0000-0000-0000-0000000256c1')$q$) LIKE 'Only administrators%');
SELECT pg_temp.ok('a non-admin sees no disabled users', NOT EXISTS (SELECT 1 FROM admin_disabled_users()));
RESET ROLE;
SELECT pg_temp.ok('anon cannot run either function',
  NOT has_function_privilege('anon', 'admin_user_usage(uuid)', 'EXECUTE') AND NOT has_function_privilege('anon', 'admin_disabled_users()', 'EXECUTE'));
