-- KAN-146 behaviour test: goal plans per salesperson and month, goals on own leads, submit / approve /
-- send back / reopen, and the record of every change.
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

INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-0000000146a1'),  -- admin
  ('00000000-0000-0000-0000-0000000146b1'),  -- sales: Anu
  ('00000000-0000-0000-0000-0000000146b2'),  -- sales: Bala
  ('00000000-0000-0000-0000-0000000146c1');  -- no sales access
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000146a1', 'admin'),
  ('00000000-0000-0000-0000-0000000146b1', 'sales'),
  ('00000000-0000-0000-0000-0000000146b2', 'sales');

GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
SET ROLE authenticated;

-- Anu: two leads, a plan for January with goals
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000146b1', false);
INSERT INTO sp_leads (id, name, phone, location) VALUES
  ('14600000-0000-0000-0000-0000000000a1', 'Ravi', '9000000146', 'Madurai'),
  ('14600000-0000-0000-0000-0000000000a2', 'Kumar', '9000000147', 'Trichy');
SELECT pg_temp.ok('a goal needs its month''s plan first', pg_temp.refused($q$INSERT INTO sp_goals (month, lead_id, goal_kwh, goal_revenue, close_by) VALUES ('2027-01-01', '14600000-0000-0000-0000-0000000000a1', 10, 120000, '2027-01-20')$q$));
INSERT INTO sp_goal_plans (month, status) VALUES ('2027-01-01', 'approved');
SELECT pg_temp.ok('a new plan is always a draft; logged', (SELECT status FROM sp_goal_plans) = 'draft' AND (SELECT count(*) FROM sp_goal_plan_events WHERE from_status IS NULL AND to_status = 'draft') = 1);
SELECT pg_temp.ok('cannot submit an empty plan', pg_temp.refused($q$UPDATE sp_goal_plans SET status = 'submitted'$q$));
INSERT INTO sp_goals (month, lead_id, goal_kwh, goal_revenue, close_by) VALUES
  ('2027-01-01', '14600000-0000-0000-0000-0000000000a1', 30.24, 359856, '2027-01-20'),
  ('2027-01-01', '14600000-0000-0000-0000-0000000000a2', 10, 120000, '2027-01-31');
SELECT pg_temp.ok('goals added on own leads', (SELECT count(*) FROM sp_goals) = 2);
SELECT pg_temp.ok('one goal per lead per month', pg_temp.refused($q$INSERT INTO sp_goals (month, lead_id, goal_kwh, goal_revenue, close_by) VALUES ('2027-01-01', '14600000-0000-0000-0000-0000000000a1', 1, 1, '2027-01-05')$q$));
SELECT pg_temp.ok('close-by must be in the month', pg_temp.refused($q$UPDATE sp_goals SET close_by = '2027-02-01' WHERE lead_id = '14600000-0000-0000-0000-0000000000a2'$q$));
SELECT pg_temp.ok('goal kWh above 0', pg_temp.refused($q$UPDATE sp_goals SET goal_kwh = 0 WHERE lead_id = '14600000-0000-0000-0000-0000000000a2'$q$));
SELECT pg_temp.ok('salesperson cannot approve own plan', pg_temp.refused($q$UPDATE sp_goal_plans SET status = 'approved'$q$));
UPDATE sp_goal_plans SET status = 'submitted';
SELECT pg_temp.ok('submitted; logged with 2 goals and 40.24 kWh', (SELECT status = 'submitted' AND submitted_at IS NOT NULL FROM sp_goal_plans)
  AND EXISTS (SELECT 1 FROM sp_goal_plan_events WHERE to_status = 'submitted' AND goals = 2 AND goal_kwh = 40.24));
SELECT pg_temp.ok('goals locked while submitted', pg_temp.refused($q$UPDATE sp_goals SET goal_kwh = 50 WHERE lead_id = '14600000-0000-0000-0000-0000000000a2'$q$)
  AND pg_temp.refused($q$DELETE FROM sp_goals WHERE lead_id = '14600000-0000-0000-0000-0000000000a2'$q$));

-- Bala: no goal on Anu's lead, sees nothing of Anu's
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000146b2', false);
SELECT pg_temp.ok('Bala sees no plans or goals of Anu', (SELECT count(*) FROM sp_goal_plans) = 0 AND (SELECT count(*) FROM sp_goals) = 0 AND (SELECT count(*) FROM sp_goal_plan_events) = 0);
INSERT INTO sp_goal_plans (month) VALUES ('2027-01-01');
SELECT pg_temp.ok('Bala cannot set a goal on Anu''s lead', pg_temp.refused($q$INSERT INTO sp_goals (month, lead_id, goal_kwh, goal_revenue, close_by) VALUES ('2027-01-01', '14600000-0000-0000-0000-0000000000a1', 5, 1, '2027-01-10')$q$));
SELECT pg_temp.ok('Bala cannot decide Anu''s plan', pg_temp.refused($q$UPDATE sp_goal_plans SET status = 'approved' WHERE owner_id = '00000000-0000-0000-0000-0000000146b1'$q$)
  OR NOT EXISTS (SELECT 1 FROM sp_goal_plans WHERE owner_id = '00000000-0000-0000-0000-0000000146b1'));
SELECT pg_temp.ok('Bala cannot make a plan for Anu', pg_temp.refused($q$INSERT INTO sp_goal_plans (owner_id, month) VALUES ('00000000-0000-0000-0000-0000000146b1', '2027-02-01')$q$));

-- No sales access
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000146c1', false);
SELECT pg_temp.ok('no sales access: no plan of own', pg_temp.refused($q$INSERT INTO sp_goal_plans (month) VALUES ('2027-01-01')$q$));

-- Admin sends back, then approves
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000146a1', false);
SELECT pg_temp.ok('admin sees both plans', (SELECT count(*) FROM sp_goal_plans) = 2);
SELECT pg_temp.ok('send back needs a comment', pg_temp.refused($q$UPDATE sp_goal_plans SET status = 'sent_back' WHERE owner_id = '00000000-0000-0000-0000-0000000146b1'$q$));
SELECT pg_temp.ok('a draft cannot be approved', pg_temp.refused($q$UPDATE sp_goal_plans SET status = 'approved' WHERE owner_id = '00000000-0000-0000-0000-0000000146b2'$q$));
UPDATE sp_goal_plans SET status = 'sent_back', admin_comment = 'Kumar goal is above his need' WHERE owner_id = '00000000-0000-0000-0000-0000000146b1';
SELECT pg_temp.ok('sent back with comment; who and when; logged', (SELECT status = 'sent_back' AND decided_by = '00000000-0000-0000-0000-0000000146a1' FROM sp_goal_plans WHERE owner_id = '00000000-0000-0000-0000-0000000146b1')
  AND EXISTS (SELECT 1 FROM sp_goal_plan_events WHERE to_status = 'sent_back' AND comment = 'Kumar goal is above his need'));
UPDATE sp_goals SET goal_kwh = 1;
SELECT pg_temp.ok('admin does not change goals', NOT EXISTS (SELECT 1 FROM sp_goals WHERE goal_kwh = 1));

-- Anu fixes and submits again; admin approves; Anu reopens
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000146b1', false);
UPDATE sp_goals SET goal_kwh = 6, goal_revenue = 72000 WHERE lead_id = '14600000-0000-0000-0000-0000000000a2';
SELECT pg_temp.ok('sent back: goals can change again', (SELECT goal_kwh FROM sp_goals WHERE lead_id = '14600000-0000-0000-0000-0000000000a2') = 6);
SELECT pg_temp.ok('salesperson cannot write the comment', pg_temp.refused($q$UPDATE sp_goal_plans SET admin_comment = 'fine'$q$));
UPDATE sp_goal_plans SET status = 'submitted';
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000146a1', false);
UPDATE sp_goal_plans SET status = 'approved', admin_comment = '' WHERE owner_id = '00000000-0000-0000-0000-0000000146b1';
SELECT pg_temp.ok('approved', (SELECT status FROM sp_goal_plans WHERE owner_id = '00000000-0000-0000-0000-0000000146b1') = 'approved');
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000146b1', false);
SELECT pg_temp.ok('goals locked once approved', pg_temp.refused($q$DELETE FROM sp_goals WHERE lead_id = '14600000-0000-0000-0000-0000000000a2'$q$));
SELECT pg_temp.ok('a lead with a goal cannot be deleted', pg_temp.refused($q$DELETE FROM sp_leads WHERE id = '14600000-0000-0000-0000-0000000000a2'$q$));
UPDATE sp_goal_plans SET status = 'draft';
SELECT pg_temp.ok('reopened to draft; goals editable', (SELECT status FROM sp_goal_plans) = 'draft' AND NOT pg_temp.refused($q$DELETE FROM sp_goals WHERE lead_id = '14600000-0000-0000-0000-0000000000a2'$q$));
SELECT pg_temp.ok('history: draft, submitted, sent back, submitted, approved, draft (6 entries)', (SELECT count(*) FROM sp_goal_plan_events) = 6);
SELECT pg_temp.ok('the record cannot be changed', pg_temp.refused($q$INSERT INTO sp_goal_plan_events (owner_id, month, to_status) VALUES ('00000000-0000-0000-0000-0000000146b1', '2027-01-01', 'approved')$q$));
RESET ROLE;
SELECT pg_temp.ok('RLS on for the new tables', (SELECT bool_and(relrowsecurity) FROM pg_class WHERE relname IN ('sp_goal_plans', 'sp_goals', 'sp_goal_plan_events')));
