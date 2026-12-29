-- KAN-263 behaviour test: a goal keeps the batteries and warranty it was set from; older goals (no lines) still save.
-- Run on a scratch database after all migrations:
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
GRANT EXECUTE ON FUNCTION pg_temp.ok(text, boolean), pg_temp.refused(text) TO authenticated;

INSERT INTO auth.users (id) VALUES ('00000000-0000-0000-0000-0000000263b1');
INSERT INTO user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-0000000263b1', 'sales');
INSERT INTO sp_warranties (id, name, months, is_default) VALUES ('26300000-0000-0000-0000-0000000000e1', 'KAN-263 test warranty', 24, false);
INSERT INTO sp_packs (id, chemistry, voltage_v, capacity_ah) VALUES ('26300000-0000-0000-0000-0000000000d1', 'LFP', 48.1, 30.1);

GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000263b1', false);
INSERT INTO sp_leads (id, name, phone, location) VALUES ('26300000-0000-0000-0000-0000000000a1', 'Ravi', '9000000263', 'Madurai'), ('26300000-0000-0000-0000-0000000000a2', 'Kumar', '9000000264', 'Trichy');
INSERT INTO sp_goal_plans (month) VALUES ('2027-01-01');

INSERT INTO sp_goals (id, month, lead_id, goal_kwh, goal_revenue, close_by, lines, warranty_id, warranty_name) VALUES
  ('26300000-0000-0000-0000-0000000000f1', '2027-01-01', '26300000-0000-0000-0000-0000000000a1', 14.448, 170000, '2027-01-20',
   '[{"pack_id":"26300000-0000-0000-0000-0000000000d1","chemistry":"LFP","voltage_v":48.1,"capacity_ah":30.1,"quantity":10}]', '26300000-0000-0000-0000-0000000000e1', 'KAN-263 test warranty');
SELECT pg_temp.ok('goal saved with its batteries and warranty', (SELECT jsonb_array_length(lines) = 1 AND warranty_name = 'KAN-263 test warranty' FROM sp_goals WHERE id = '26300000-0000-0000-0000-0000000000f1'));
INSERT INTO sp_goals (month, lead_id, goal_kwh, goal_revenue, close_by) VALUES ('2027-01-01', '26300000-0000-0000-0000-0000000000a2', 5, 50000, '2027-01-25');
SELECT pg_temp.ok('a goal without batteries still saves (older goals)', (SELECT count(*) FROM sp_goals) = 2);
SELECT pg_temp.ok('lines must be a list', pg_temp.refused($q$UPDATE sp_goals SET lines = '{"a":1}' WHERE id = '26300000-0000-0000-0000-0000000000f1'$q$));
SELECT pg_temp.ok('an empty list is refused', pg_temp.refused($q$UPDATE sp_goals SET lines = '[]' WHERE id = '26300000-0000-0000-0000-0000000000f1'$q$));
SELECT pg_temp.ok('unknown warranty refused', pg_temp.refused($q$UPDATE sp_goals SET warranty_id = '26300000-0000-0000-0000-0000000000ee' WHERE id = '26300000-0000-0000-0000-0000000000f1'$q$));
UPDATE sp_goal_plans SET status = 'submitted' WHERE month = '2027-01-01';
SELECT pg_temp.ok('plan lock still holds for batteries', pg_temp.refused($q$UPDATE sp_goals SET lines = NULL WHERE id = '26300000-0000-0000-0000-0000000000f1'$q$));
RESET ROLE;
SELECT pg_temp.ok('a warranty on a goal cannot be deleted', pg_temp.refused($q$DELETE FROM sp_warranties WHERE id = '26300000-0000-0000-0000-0000000000e1'$q$));
