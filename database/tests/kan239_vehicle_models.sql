-- KAN-239 behaviour test: the make / model list. Run on a scratch database after all migrations:
--   (echo "BEGIN; SET LOCAL vs_test.scratch = 'yes';"; cat this file; echo ROLLBACK) | psql -At -q -v ON_ERROR_STOP=1   -> every line PASS
-- SCRATCH DATABASE ONLY: it inserts test users. Never run it on hosted Supabase.
DO $$ BEGIN IF current_setting('vs_test.scratch', true) IS DISTINCT FROM 'yes' THEN
  RAISE EXCEPTION 'Test for a scratch database only: not run, nothing was changed. Never run tests on hosted Supabase.';
END IF; END $$;
SET client_min_messages = warning;

INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-000000239a01'),  -- service admin
  ('00000000-0000-0000-0000-000000239a02'),  -- advisor
  ('00000000-0000-0000-0000-000000239a03'),  -- technician
  ('00000000-0000-0000-0000-000000239a04');  -- sales (no service rights)
-- A test role with the service admin's rights (service_admin itself exists only on hosted).
INSERT INTO role_catalog (role, label) VALUES ('t239_service_admin', 'Service admin (test)');
INSERT INTO role_permissions (role, permission, resource) VALUES
  ('t239_service_admin', 'view_job_cards', 'vehicle_service'),
  ('t239_service_admin', 'manage_service_setup', 'vehicle_service');
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-000000239a01', 't239_service_admin'),
  ('00000000-0000-0000-0000-000000239a02', 'service_advisor'),
  ('00000000-0000-0000-0000-000000239a03', 'service_technician'),
  ('00000000-0000-0000-0000-000000239a04', 'sales');
INSERT INTO vs_vehicle_models (id, name) VALUES ('23900000-0000-0000-0000-000000000001', 'Test Model One');

CREATE FUNCTION pg_temp.ok(label text, cond boolean) RETURNS text LANGUAGE sql AS $$ SELECT CASE WHEN cond THEN 'PASS ' ELSE 'FAIL ' END || label $$;
CREATE FUNCTION pg_temp.fails(sql text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN EXECUTE sql; RETURN false; EXCEPTION WHEN OTHERS THEN RETURN true; END $$;
GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
SET ROLE authenticated;

-- Service admin keeps the list
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000239a01', false);
SELECT pg_temp.ok('admin: reads the list', (SELECT count(*) FROM vs_vehicle_models WHERE name = 'Test Model One') = 1);
SELECT pg_temp.ok('admin: adds a model', NOT pg_temp.fails($q$INSERT INTO vs_vehicle_models (name) VALUES ('Test Model Two')$q$));
SELECT pg_temp.ok('admin: same name in other case refused', pg_temp.fails($q$INSERT INTO vs_vehicle_models (name) VALUES (' test model two ')$q$));
SELECT pg_temp.ok('admin: blank name refused', pg_temp.fails($q$INSERT INTO vs_vehicle_models (name) VALUES ('   ')$q$));
WITH u AS (UPDATE vs_vehicle_models SET name = 'Test Model 1', active = false WHERE id = '23900000-0000-0000-0000-000000000001' RETURNING 1)
SELECT pg_temp.ok('admin: renames and retires', (SELECT count(*) FROM u) = 1);
WITH d AS (DELETE FROM vs_vehicle_models WHERE id = '23900000-0000-0000-0000-000000000001' RETURNING 1)
SELECT pg_temp.ok('admin: cannot delete (retire instead)', (SELECT count(*) FROM d) = 0);

-- Advisor reads, cannot change
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000239a02', false);
SELECT pg_temp.ok('advisor: reads the list (incl. retired)', (SELECT count(*) FROM vs_vehicle_models WHERE name LIKE 'Test Model%') = 2);
SELECT pg_temp.ok('advisor: cannot add', pg_temp.fails($q$INSERT INTO vs_vehicle_models (name) VALUES ('Advisor Model')$q$));
WITH u AS (UPDATE vs_vehicle_models SET active = true WHERE name = 'Test Model 1' RETURNING 1)
SELECT pg_temp.ok('advisor: cannot change', (SELECT count(*) FROM u) = 0);

-- Technician and sales see nothing
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000239a03', false);
SELECT pg_temp.ok('technician: reads nothing', (SELECT count(*) FROM vs_vehicle_models) = 0);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000239a04', false);
SELECT pg_temp.ok('sales: reads nothing', (SELECT count(*) FROM vs_vehicle_models) = 0);
SELECT pg_temp.ok('sales: cannot add', pg_temp.fails($q$INSERT INTO vs_vehicle_models (name) VALUES ('Sales Model')$q$));
RESET ROLE;
