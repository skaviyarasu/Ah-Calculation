-- KAN-273 behaviour test: goals added after the month's plan was approved; the admin approves or declines each one.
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
  ('00000000-0000-0000-0000-0000000273a1'),  -- admin who also sells
  ('00000000-0000-0000-0000-0000000273b1');  -- sales: Anu
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000273a1', 'admin'),
  ('00000000-0000-0000-0000-0000000273b1', 'sales');
GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
CREATE FUNCTION pg_temp.act_as(n text) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000273' || n, false) $$;
CREATE FUNCTION pg_temp.g(n text) RETURNS sp_goals LANGUAGE sql AS $$ SELECT * FROM sp_goals WHERE lead_id = ('27300000-0000-0000-0000-0000000000' || n)::uuid $$;
GRANT EXECUTE ON FUNCTION pg_temp.act_as(text), pg_temp.g(text) TO authenticated;
SET ROLE authenticated;

-- Anu: a plan with one goal, submitted
SELECT pg_temp.act_as('b1');
INSERT INTO sp_leads (id, name, phone, location) VALUES
  ('27300000-0000-0000-0000-0000000000a1', 'Ravi', '9000000273', 'Madurai'),
  ('27300000-0000-0000-0000-0000000000a2', 'Kumar', '9000000274', 'Trichy'),
  ('27300000-0000-0000-0000-0000000000a3', 'Mani', '9000000275', 'Salem');
INSERT INTO sp_goal_plans (month) VALUES ('2027-01-01');
INSERT INTO sp_goals (month, lead_id, goal_kwh, goal_revenue, close_by, added_status) VALUES ('2027-01-01', '27300000-0000-0000-0000-0000000000a1', 10, 120000, '2027-01-20', 'approved');
SELECT pg_temp.ok('a goal in a draft plan is part of the plan, whatever was asked', (pg_temp.g('a1')).added_status IS NULL);
UPDATE sp_goal_plans SET status = 'submitted';
SELECT pg_temp.ok('no goal added while the plan waits for approval', pg_temp.refused($q$INSERT INTO sp_goals (month, lead_id, goal_kwh, goal_revenue, close_by) VALUES ('2027-01-01', '27300000-0000-0000-0000-0000000000a2', 5, 60000, '2027-01-25')$q$));
SELECT pg_temp.act_as('a1');
UPDATE sp_goal_plans SET status = 'approved' WHERE owner_id = '00000000-0000-0000-0000-0000000273b1';

-- Anu adds two goals to the approved plan
SELECT pg_temp.act_as('b1');
INSERT INTO sp_goals (month, lead_id, goal_kwh, goal_revenue, close_by, added_status) VALUES
  ('2027-01-01', '27300000-0000-0000-0000-0000000000a2', 5, 60000, '2027-01-25', 'approved'),
  ('2027-01-01', '27300000-0000-0000-0000-0000000000a3', 7, 84000, '2027-01-28', NULL);
SELECT pg_temp.ok('added goals wait, even when sent as approved', (pg_temp.g('a2')).added_status = 'waiting' AND (pg_temp.g('a3')).added_status = 'waiting');
SELECT pg_temp.ok('the plan stays approved', (SELECT status FROM sp_goal_plans) = 'approved');
SELECT pg_temp.ok('the approved goal stays locked', pg_temp.refused($q$UPDATE sp_goals SET goal_kwh = 99 WHERE lead_id = '27300000-0000-0000-0000-0000000000a1'$q$) AND pg_temp.refused($q$DELETE FROM sp_goals WHERE lead_id = '27300000-0000-0000-0000-0000000000a1'$q$));
UPDATE sp_goals SET goal_kwh = 6, added_status = 'approved' WHERE lead_id = '27300000-0000-0000-0000-0000000000a2';
SELECT pg_temp.ok('a waiting goal can change and still waits', (pg_temp.g('a2')).goal_kwh = 6 AND (pg_temp.g('a2')).added_status = 'waiting');
SELECT pg_temp.ok('a salesperson cannot approve it', pg_temp.refused($q$SELECT sp_decide_added_goal((pg_temp.g('a2')).id, true)$q$));

-- Admin decides
SELECT pg_temp.act_as('a1');
SELECT pg_temp.ok('a goal changed meanwhile is not approved unseen', pg_temp.refused($q$SELECT sp_decide_added_goal((pg_temp.g('a2')).id, true, NULL, '2027-01-01')$q$));
SELECT sp_decide_added_goal((pg_temp.g('a2')).id, true, NULL, (pg_temp.g('a2')).updated_at);
SELECT pg_temp.ok('approved', (pg_temp.g('a2')).added_status = 'approved');
SELECT pg_temp.ok('declining needs a reason', pg_temp.refused($q$SELECT sp_decide_added_goal((pg_temp.g('a3')).id, false, ' ')$q$));
SELECT sp_decide_added_goal((pg_temp.g('a3')).id, false, 'Ask the quantity first');
SELECT pg_temp.ok('declined with the reason', (pg_temp.g('a3')).added_status = 'declined' AND (pg_temp.g('a3')).added_comment = 'Ask the quantity first');
SELECT pg_temp.ok('decided only once', pg_temp.refused($q$SELECT sp_decide_added_goal((pg_temp.g('a2')).id, false, 'no')$q$));
SELECT pg_temp.ok('a goal of the plan itself is not decided alone', pg_temp.refused($q$SELECT sp_decide_added_goal((pg_temp.g('a1')).id, false, 'no')$q$));
SELECT pg_temp.ok('both decisions in the history with the goals that count (2 goals, 16 kWh)',
  (SELECT count(*) FROM sp_goal_plan_events WHERE from_status = 'approved' AND to_status = 'approved' AND goals = 2 AND goal_kwh = 16 AND comment IN ('Added goal approved: Kumar', 'Added goal declined: Mani - Ask the quantity first')) = 2);

-- Anu: the approved one is locked, the declined one goes again
SELECT pg_temp.act_as('b1');
SELECT pg_temp.ok('an added goal is locked once approved', pg_temp.refused($q$DELETE FROM sp_goals WHERE lead_id = '27300000-0000-0000-0000-0000000000a2'$q$));
UPDATE sp_goals SET goal_kwh = 4 WHERE lead_id = '27300000-0000-0000-0000-0000000000a3';
SELECT pg_temp.ok('a declined goal changed waits again, reason cleared', (pg_temp.g('a3')).added_status = 'waiting' AND (pg_temp.g('a3')).added_comment IS NULL);

-- reopening: all goals are part of the plan again
UPDATE sp_goal_plans SET status = 'draft';
SELECT pg_temp.ok('reopened plan takes in the added goals', (SELECT count(*) FROM sp_goals WHERE added_status IS NULL) = 3);
SELECT pg_temp.ok('and they can change', NOT pg_temp.refused($q$DELETE FROM sp_goals WHERE lead_id = '27300000-0000-0000-0000-0000000000a1'$q$));
SELECT pg_temp.act_as('a1');
SELECT pg_temp.ok('no decision on a goal of a draft plan', pg_temp.refused($q$SELECT sp_decide_added_goal((pg_temp.g('a3')).id, true)$q$));

-- an admin who sells: their own added goal counts at once
INSERT INTO sp_leads (id, name, phone, location) VALUES ('27300000-0000-0000-0000-0000000000c1', 'Own one', '9000000276', 'Salem'), ('27300000-0000-0000-0000-0000000000c2', 'Own two', '9000000277', 'Salem');
INSERT INTO sp_goal_plans (month) VALUES ('2027-02-01');
INSERT INTO sp_goals (month, lead_id, goal_kwh, goal_revenue, close_by) VALUES ('2027-02-01', '27300000-0000-0000-0000-0000000000c1', 3, 1, '2027-02-20');
UPDATE sp_goal_plans SET status = 'submitted' WHERE month = '2027-02-01' AND owner_id = '00000000-0000-0000-0000-0000000273a1';
UPDATE sp_goal_plans SET status = 'approved' WHERE month = '2027-02-01' AND owner_id = '00000000-0000-0000-0000-0000000273a1';
INSERT INTO sp_goals (month, lead_id, goal_kwh, goal_revenue, close_by) VALUES ('2027-02-01', '27300000-0000-0000-0000-0000000000c2', 3, 1, '2027-02-20');
SELECT pg_temp.ok('an admin''s own added goal is approved at once', (pg_temp.g('c2')).added_status = 'approved');
RESET ROLE;
SELECT pg_temp.ok('signed-out users cannot call it', NOT has_function_privilege('anon', 'sp_decide_added_goal(uuid, boolean, text, timestamptz)', 'EXECUTE'));
