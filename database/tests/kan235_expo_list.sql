-- KAN-235 behaviour test: the marketing admin keeps the list of expos (mk_expos); a lead picks its expo (expo_id)
-- and takes its name; a closed expo takes no new leads; old leads were linked by the migration.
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

INSERT INTO role_catalog (role, label) VALUES ('t235_mk_mgr', 'Marketing Manager') ON CONFLICT DO NOTHING;
INSERT INTO role_permissions (role, permission, resource) VALUES ('t235_mk_mgr', 'admin_marketing', 'marketing');
INSERT INTO auth.users (id, raw_user_meta_data) VALUES
  ('00000000-0000-0000-0000-0000000235b1', '{"full_name": "Anu"}'),     -- marketing
  ('00000000-0000-0000-0000-0000000235c1', '{"full_name": "Chitra"}'),  -- marketing manager
  ('00000000-0000-0000-0000-0000000235d1', '{"full_name": "Dinesh"}');  -- sales
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000235b1', 'marketing'),
  ('00000000-0000-0000-0000-0000000235c1', 't235_mk_mgr'),
  ('00000000-0000-0000-0000-0000000235d1', 'sales');

GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
SET ROLE authenticated;

-- The marketing manager keeps the list
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000235c1', false);
INSERT INTO mk_expos (id, name, place, starts_on, ends_on) VALUES
  ('40000000-0000-0000-0000-000000000235', 'Build Expo 2026', 'Chennai Trade Centre', '2026-12-26', '2026-12-28'),
  ('40000000-0000-0000-0000-000000000236', 'EV Expo Coimbatore', NULL, NULL, NULL);
SELECT pg_temp.ok('manager adds expos, created_by stamped',
  (SELECT count(*) = 2 AND bool_and(created_by = '00000000-0000-0000-0000-0000000235c1' AND active) FROM mk_expos WHERE id::text LIKE '40000000%'));
SELECT pg_temp.ok('same name again refused (case and spaces ignored)',
  pg_temp.error_of($q$INSERT INTO mk_expos (name) VALUES ('  build expo 2026 ')$q$) LIKE '%mk_expos_name_idx%');
SELECT pg_temp.ok('end before start refused',
  pg_temp.error_of($q$INSERT INTO mk_expos (name, starts_on, ends_on) VALUES ('X', '2026-12-28', '2026-12-26')$q$) LIKE '%mk_expos_dates_check%');
DELETE FROM mk_expos WHERE id = '40000000-0000-0000-0000-000000000236';
SELECT pg_temp.ok('an expo is never deleted', EXISTS (SELECT 1 FROM mk_expos WHERE id = '40000000-0000-0000-0000-000000000236'));

-- A member records leads with the expo
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000235b1', false);
SELECT pg_temp.ok('member sees the expos', (SELECT count(*) FROM mk_expos WHERE id::text LIKE '40000000%') = 2);
SELECT pg_temp.ok('member cannot add an expo',
  pg_temp.error_of($q$INSERT INTO mk_expos (name) VALUES ('My expo')$q$) LIKE '%row-level security%');
UPDATE mk_expos SET name = 'Renamed by member' WHERE id = '40000000-0000-0000-0000-000000000235';
SELECT pg_temp.ok('member cannot change an expo', (SELECT name FROM mk_expos WHERE id = '40000000-0000-0000-0000-000000000235') = 'Build Expo 2026');
INSERT INTO mk_expo_leads (id, event_name, expo_id, name, mobile, segment) VALUES
  ('30000000-0000-0000-0000-000000000235', 'typed something else', '40000000-0000-0000-0000-000000000235', 'Ravi', '9876543210', 'ev_owner');
SELECT pg_temp.ok('lead takes the expo name',
  (SELECT event_name = 'Build Expo 2026' FROM mk_expo_leads WHERE id = '30000000-0000-0000-0000-000000000235'));
UPDATE mk_expo_leads SET expo_id = '40000000-0000-0000-0000-000000000236' WHERE id = '30000000-0000-0000-0000-000000000235';
SELECT pg_temp.ok('changing the expo changes the name',
  (SELECT event_name = 'EV Expo Coimbatore' FROM mk_expo_leads WHERE id = '30000000-0000-0000-0000-000000000235'));
UPDATE mk_expo_leads SET expo_id = '40000000-0000-0000-0000-000000000235' WHERE id = '30000000-0000-0000-0000-000000000235';

-- The manager closes Build Expo and renames it
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000235c1', false);
UPDATE mk_expos SET active = false, name = 'Build Expo 2026 Chennai', created_by = NULL WHERE id = '40000000-0000-0000-0000-000000000235';
SELECT pg_temp.ok('manager closes and renames; created_by kept',
  (SELECT NOT active AND name = 'Build Expo 2026 Chennai' AND created_by = '00000000-0000-0000-0000-0000000235c1' FROM mk_expos WHERE id = '40000000-0000-0000-0000-000000000235'));
SELECT pg_temp.ok('a lead keeps the name it was saved with',
  (SELECT event_name = 'Build Expo 2026' AND expo_id = '40000000-0000-0000-0000-000000000235' FROM mk_expo_leads WHERE id = '30000000-0000-0000-0000-000000000235'));

SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000235b1', false);
SELECT pg_temp.ok('closed expo takes no new lead',
  pg_temp.error_of($q$INSERT INTO mk_expo_leads (event_name, expo_id, name, mobile, segment) VALUES ('x', '40000000-0000-0000-0000-000000000235', 'Meena', '9876500000', 'architect')$q$) LIKE '%This expo is closed%');
SELECT pg_temp.ok('lead already at a closed expo can still be changed',
  pg_temp.error_of($q$UPDATE mk_expo_leads SET notes = 'Called back' WHERE id = '30000000-0000-0000-0000-000000000235'$q$) IS NULL);
SELECT pg_temp.ok('a lead cannot move to a closed expo',
  pg_temp.error_of($q$UPDATE mk_expo_leads SET expo_id = '40000000-0000-0000-0000-000000000236' WHERE id = '30000000-0000-0000-0000-000000000235'$q$) IS NULL
  AND pg_temp.error_of($q$UPDATE mk_expo_leads SET expo_id = '40000000-0000-0000-0000-000000000235' WHERE id = '30000000-0000-0000-0000-000000000235'$q$) LIKE '%This expo is closed%');
SELECT pg_temp.ok('a lead without an expo (older app) still saves as typed',
  pg_temp.error_of($q$INSERT INTO mk_expo_leads (event_name, name, mobile, segment) VALUES ('Old app expo', 'Kumar', '9876511111', 'electrician')$q$) IS NULL);

-- Sales sees no expos
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000235d1', false);
SELECT pg_temp.ok('sales sees no expos', NOT EXISTS (SELECT 1 FROM mk_expos));
RESET ROLE;
