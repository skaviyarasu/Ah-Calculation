-- KAN-167 / KAN-168 behaviour test: module admin permissions (admin_service, admin_sales, admin_cell_grading)
-- give admin rights in ONE module only, never users and roles; use_job_optimizer is seeded for creator + verifier.
-- Run on a scratch database after all migrations (and seed.sql for the roles):
--   (echo "BEGIN; SET LOCAL vs_test.scratch = 'yes';"; cat this file; echo ROLLBACK) | psql -At -q -v ON_ERROR_STOP=1   -> every line PASS
-- SCRATCH DATABASE ONLY. Never run it on hosted Supabase.
DO $$ BEGIN IF current_setting('vs_test.scratch', true) IS DISTINCT FROM 'yes' THEN
  RAISE EXCEPTION 'Test for a scratch database only: not run, nothing was changed. Never run tests on hosted Supabase.';
END IF; END $$;
SET client_min_messages = warning;

CREATE FUNCTION pg_temp.ok(label text, cond boolean) RETURNS text LANGUAGE sql AS $$ SELECT CASE WHEN cond THEN 'PASS ' ELSE 'FAIL ' END || label $$;
CREATE FUNCTION pg_temp.refused(stmt text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE stmt;
  RETURN false;
EXCEPTION WHEN OTHERS THEN
  RETURN true;
END $$;
CREATE FUNCTION pg_temp.error_of(stmt text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE stmt;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RETURN SQLERRM;
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.ok(text, boolean), pg_temp.refused(text), pg_temp.error_of(text) TO authenticated;

-- seeded by the migration
SELECT pg_temp.ok('use_job_optimizer seeded for creator and verifier, not for user',
  (SELECT count(*) FROM role_permissions WHERE permission = 'use_job_optimizer' AND resource = 'jobs' AND role IN ('creator', 'verifier')) = 2
  AND NOT EXISTS (SELECT 1 FROM role_permissions WHERE permission = 'use_job_optimizer' AND role = 'user'));
SELECT pg_temp.ok('module admin permissions listed for the admin role',
  (SELECT count(*) FROM role_permissions WHERE role = 'admin' AND permission IN ('admin_service', 'admin_sales', 'admin_cell_grading')) = 3);

-- roles an admin would make in Admin Studio
INSERT INTO role_catalog (role, label) VALUES ('t167_service_mgr', 'Service Manager'), ('t167_service_desk', 'Service desk'),
  ('t167_sales_mgr', 'Sales Manager'), ('t167_grading_mgr', 'Grading Manager');
INSERT INTO role_permissions (role, permission, resource) VALUES
  ('t167_service_mgr', 'view_job_cards', 'vehicle_service'), ('t167_service_mgr', 'manage_job_cards', 'vehicle_service'),
  ('t167_service_mgr', 'manage_service_setup', 'vehicle_service'), ('t167_service_mgr', 'admin_service', 'vehicle_service'),
  ('t167_service_desk', 'view_job_cards', 'vehicle_service'), ('t167_service_desk', 'manage_job_cards', 'vehicle_service'),
  ('t167_sales_mgr', 'use_price_calculator', 'sales'), ('t167_sales_mgr', 'admin_sales', 'sales'),
  ('t167_grading_mgr', 'process_grading_reports', 'cell_grouping'), ('t167_grading_mgr', 'admin_cell_grading', 'cell_grouping');

INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-0000000167a1'),  -- admin
  ('00000000-0000-0000-0000-0000000167c1'),  -- service manager (admin_service)
  ('00000000-0000-0000-0000-0000000167c2'),  -- service desk (no admin_service)
  ('00000000-0000-0000-0000-0000000167d1'),  -- sales manager (admin_sales)
  ('00000000-0000-0000-0000-0000000167d2'),  -- salesperson Anu
  ('00000000-0000-0000-0000-0000000167d3'),  -- salesperson Bala
  ('00000000-0000-0000-0000-0000000167e1'),  -- grading manager (admin_cell_grading)
  ('00000000-0000-0000-0000-0000000167e2');  -- operator
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000167a1', 'admin'),
  ('00000000-0000-0000-0000-0000000167c1', 't167_service_mgr'),
  ('00000000-0000-0000-0000-0000000167c2', 't167_service_desk'),
  ('00000000-0000-0000-0000-0000000167d1', 't167_sales_mgr'),
  ('00000000-0000-0000-0000-0000000167d2', 'sales'),
  ('00000000-0000-0000-0000-0000000167d3', 'sales'),
  ('00000000-0000-0000-0000-0000000167e1', 't167_grading_mgr'),
  ('00000000-0000-0000-0000-0000000167e2', 'operator');
INSERT INTO role_permissions (role, permission, resource) VALUES ('operator', 'process_grading_reports', 'cell_grouping') ON CONFLICT DO NOTHING;

-- a grading run (written as the table owner)
INSERT INTO cell_grouping_runs (id, user_id, chemistry, input_kind, input_file_name, cells_grouped, group_counts)
VALUES ('16700000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000167e2', 'LFP', 'csv', 'run.csv', 1, '{}');

GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
SET ROLE authenticated;

-- the helpers, per person
CREATE TEMP TABLE IF NOT EXISTS t167 (who text, svc boolean, sales boolean, grading boolean, full_admin boolean);
CREATE FUNCTION pg_temp.as_user(p_who text, p_id text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', p_id, false);
  INSERT INTO t167 VALUES (p_who, vs_is_service_admin(), sp_is_sales_admin(), cell_grouping_is_admin(), is_current_user_admin());
END $$;
RESET ROLE;
GRANT ALL ON t167 TO authenticated;
GRANT EXECUTE ON FUNCTION pg_temp.as_user(text, text) TO authenticated;
SET ROLE authenticated;
SELECT pg_temp.as_user('admin', '00000000-0000-0000-0000-0000000167a1');
SELECT pg_temp.as_user('service mgr', '00000000-0000-0000-0000-0000000167c1');
SELECT pg_temp.as_user('service desk', '00000000-0000-0000-0000-0000000167c2');
SELECT pg_temp.as_user('sales mgr', '00000000-0000-0000-0000-0000000167d1');
SELECT pg_temp.as_user('salesperson', '00000000-0000-0000-0000-0000000167d2');
SELECT pg_temp.as_user('grading mgr', '00000000-0000-0000-0000-0000000167e1');
SELECT pg_temp.as_user('operator', '00000000-0000-0000-0000-0000000167e2');
SELECT pg_temp.ok('Administrator is admin in every module', (SELECT svc AND sales AND grading AND full_admin FROM t167 WHERE who = 'admin'));
SELECT pg_temp.ok('service manager: service admin only', (SELECT svc AND NOT sales AND NOT grading AND NOT full_admin FROM t167 WHERE who = 'service mgr'));
SELECT pg_temp.ok('sales manager: sales admin only', (SELECT NOT svc AND sales AND NOT grading AND NOT full_admin FROM t167 WHERE who = 'sales mgr'));
SELECT pg_temp.ok('grading manager: grading admin only', (SELECT NOT svc AND NOT sales AND grading AND NOT full_admin FROM t167 WHERE who = 'grading mgr'));
SELECT pg_temp.ok('service desk, salesperson, operator: no module admin',
  NOT EXISTS (SELECT 1 FROM t167 WHERE who IN ('service desk', 'salesperson', 'operator') AND (svc OR sales OR grading OR full_admin)));

-- service: reopen is for the service admin (an unknown card reaches the "not found" check, past the admin check)
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000167c2', false);
SELECT pg_temp.ok('service desk cannot reopen a job card',
  pg_temp.error_of($q$SELECT vs_reopen_job_card('16700000-0000-0000-0000-0000000000c9')$q$) = 'Only an administrator or a service admin can reopen a job card');
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000167c1', false);
SELECT pg_temp.ok('service manager passes the reopen check',
  pg_temp.error_of($q$SELECT vs_reopen_job_card('16700000-0000-0000-0000-0000000000c9')$q$) = 'Job card not found');
SELECT pg_temp.ok('service manager sees no sales leads and no grading runs',
  NOT sp_lead_owner_ok('00000000-0000-0000-0000-0000000167d2') AND (SELECT count(*) FROM cell_grouping_runs) = 0);

-- module admins never manage users, roles or permissions
SELECT pg_temp.ok('service manager cannot give itself the Administrator role',
  pg_temp.refused($q$INSERT INTO user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-0000000167c1', 'admin')$q$)
  AND NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = '00000000-0000-0000-0000-0000000167c1' AND role = 'admin'));
SELECT pg_temp.ok('service manager cannot add permissions to a role',
  pg_temp.refused($q$INSERT INTO role_permissions (role, permission, resource) VALUES ('t167_service_mgr', 'admin_sales', 'sales')$q$)
  AND NOT EXISTS (SELECT 1 FROM role_permissions WHERE role = 't167_service_mgr' AND permission = 'admin_sales'));

-- sales: two salespeople's leads; the sales manager sees and assigns them, a salesperson only their own
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000167d2', false);
INSERT INTO sp_leads (id, name, phone, location) VALUES ('16700000-0000-0000-0000-0000000000b1', 'Ravi', '9000000167', 'Madurai');
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000167d3', false);
INSERT INTO sp_leads (id, name, phone, location) VALUES ('16700000-0000-0000-0000-0000000000b2', 'Kumar', '9000000168', 'Trichy');
SELECT pg_temp.ok('a salesperson sees only own leads', (SELECT count(*) FROM sp_leads) = 1);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000167d1', false);
SELECT pg_temp.ok('sales manager sees every lead', (SELECT count(*) FROM sp_leads WHERE id::text LIKE '16700000%') = 2);
SELECT pg_temp.ok('sales manager lists the salespeople', (SELECT count(*) FROM sp_salespeople() WHERE user_id::text LIKE '00000000-0000-0000-0000-0000000167d%') = 3);
UPDATE sp_leads SET owner_id = '00000000-0000-0000-0000-0000000167d2' WHERE id = '16700000-0000-0000-0000-0000000000b2';
SELECT pg_temp.ok('sales manager assigns a lead to another salesperson',
  (SELECT owner_id = '00000000-0000-0000-0000-0000000167d2' AND assigned_by = '00000000-0000-0000-0000-0000000167d1' FROM sp_leads WHERE id = '16700000-0000-0000-0000-0000000000b2'));
INSERT INTO sp_targets (owner_id, month, kwh_target, revenue_target) VALUES ('00000000-0000-0000-0000-0000000167d2', '2027-01-01', 50, 600000);
SELECT pg_temp.ok('sales manager sets a target', EXISTS (SELECT 1 FROM sp_targets WHERE owner_id = '00000000-0000-0000-0000-0000000167d2'));
SELECT pg_temp.ok('sales manager cannot reopen a job card or read grading runs',
  pg_temp.error_of($q$SELECT vs_reopen_job_card('16700000-0000-0000-0000-0000000000c9')$q$) LIKE 'Only an administrator%'
  AND (SELECT count(*) FROM cell_grouping_runs) = 0);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000167d3', false);
SELECT pg_temp.ok('a salesperson cannot set targets', pg_temp.refused($q$INSERT INTO sp_targets (owner_id, month, kwh_target, revenue_target) VALUES ('00000000-0000-0000-0000-0000000167d3', '2027-02-01', 50, 600000)$q$));

-- cell grading: grading history (runs) for the grading admin, not for an operator
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000167e2', false);
SELECT pg_temp.ok('operator does not read grading history', (SELECT count(*) FROM cell_grouping_runs) = 0);
SELECT pg_temp.ok('operator cannot approve devices', pg_temp.error_of($q$SELECT cell_grouping_decide_device('16700000-0000-0000-0000-0000000000e9', 'approve')$q$) LIKE 'Only administrators%');
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000167e1', false);
SELECT pg_temp.ok('grading manager reads grading history', (SELECT count(*) FROM cell_grouping_runs) = 1);
SELECT pg_temp.ok('grading manager passes the device approval check', pg_temp.error_of($q$SELECT cell_grouping_decide_device('16700000-0000-0000-0000-0000000000e9', 'approve')$q$) = 'Device not found.');
SELECT pg_temp.ok('grading manager is treated as admin by the office check', (cell_grouping_office_status()->>'is_admin')::boolean);
SELECT pg_temp.ok('grading manager sees no sales leads', (SELECT count(*) FROM sp_leads WHERE id::text LIKE '16700000%') = 0);

RESET ROLE;
