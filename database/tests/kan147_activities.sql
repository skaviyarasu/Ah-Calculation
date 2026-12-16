-- KAN-147 behaviour test: activities on own leads (done / cancelled / reschedule with reason, kept),
-- challenges raised to the admin and replied, and what others can see.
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
  ('00000000-0000-0000-0000-0000000147a1'),  -- admin
  ('00000000-0000-0000-0000-0000000147b1'),  -- sales: Anu
  ('00000000-0000-0000-0000-0000000147b2');  -- sales: Bala
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000147a1', 'admin'),
  ('00000000-0000-0000-0000-0000000147b1', 'sales'),
  ('00000000-0000-0000-0000-0000000147b2', 'sales');

GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
SET ROLE authenticated;

-- Anu: a lead with a goal, activities toward it
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000147b1', false);
INSERT INTO sp_leads (id, name, phone, location) VALUES
  ('14700000-0000-0000-0000-0000000000a1', 'Ravi', '9000000148', 'Madurai'),
  ('14700000-0000-0000-0000-0000000000a2', 'Kumar', '9000000149', 'Trichy');
INSERT INTO sp_goal_plans (month) VALUES ('2027-01-01');
INSERT INTO sp_goals (id, month, lead_id, goal_kwh, goal_revenue, close_by) VALUES
  ('14700000-0000-0000-0000-0000000000f1', '2027-01-01', '14700000-0000-0000-0000-0000000000a1', 10, 120000, '2027-01-20');
INSERT INTO sp_activities (id, lead_id, goal_id, kind, title, due_on) VALUES
  ('14700000-0000-0000-0000-0000000000c1', '14700000-0000-0000-0000-0000000000a1', '14700000-0000-0000-0000-0000000000f1', 'demo', '  Demo at shop ', '2027-01-10'),
  ('14700000-0000-0000-0000-0000000000c2', '14700000-0000-0000-0000-0000000000a1', NULL, 'call', NULL, '2027-01-05'),
  ('14700000-0000-0000-0000-0000000000c3', '14700000-0000-0000-0000-0000000000a2', NULL, 'visit', NULL, '2027-01-06');
SELECT pg_temp.ok('activities added, title trimmed', (SELECT count(*) FROM sp_activities) = 3 AND (SELECT title FROM sp_activities WHERE id = '14700000-0000-0000-0000-0000000000c1') = 'Demo at shop');
SELECT pg_temp.ok('a new activity starts planned', pg_temp.refused($q$INSERT INTO sp_activities (lead_id, kind, due_on, status, outcome) VALUES ('14700000-0000-0000-0000-0000000000a1', 'call', '2027-01-03', 'done', 'x')$q$));
SELECT pg_temp.ok('unknown kind refused', pg_temp.refused($q$INSERT INTO sp_activities (lead_id, kind, due_on) VALUES ('14700000-0000-0000-0000-0000000000a1', 'lunch', '2027-01-03')$q$));
SELECT pg_temp.ok('goal must be on the same lead', pg_temp.refused($q$INSERT INTO sp_activities (lead_id, goal_id, kind, due_on) VALUES ('14700000-0000-0000-0000-0000000000a2', '14700000-0000-0000-0000-0000000000f1', 'call', '2027-01-03')$q$));
SELECT pg_temp.ok('due date cannot move without a reason', pg_temp.refused($q$UPDATE sp_activities SET due_on = '2027-01-12' WHERE id = '14700000-0000-0000-0000-0000000000c1'$q$));
SELECT pg_temp.ok('reschedule needs a reason', pg_temp.refused($q$SELECT sp_reschedule_activity('14700000-0000-0000-0000-0000000000c1', '2027-01-12', ' ')$q$));
SELECT sp_reschedule_activity('14700000-0000-0000-0000-0000000000c1', '2027-01-12', 'Customer travelling');
SELECT pg_temp.ok('rescheduled with reason: date moved, count 1, kept', (SELECT due_on = '2027-01-12' AND reschedules = 1 FROM sp_activities WHERE id = '14700000-0000-0000-0000-0000000000c1')
  AND EXISTS (SELECT 1 FROM sp_activity_reschedules WHERE old_due_on = '2027-01-10' AND new_due_on = '2027-01-12' AND reason = 'Customer travelling' AND changed_by = '00000000-0000-0000-0000-0000000147b1'));
SELECT pg_temp.ok('reason does not linger after the reschedule', pg_temp.refused($q$UPDATE sp_activities SET due_on = '2027-01-13' WHERE id = '14700000-0000-0000-0000-0000000000c1'$q$));
SELECT pg_temp.ok('done needs an outcome', pg_temp.refused($q$UPDATE sp_activities SET status = 'done' WHERE id = '14700000-0000-0000-0000-0000000000c2'$q$));
UPDATE sp_activities SET status = 'done', outcome = 'Interested, wants a demo' WHERE id = '14700000-0000-0000-0000-0000000000c2';
SELECT pg_temp.ok('done with outcome, closed time stamped', (SELECT status = 'done' AND closed_at IS NOT NULL FROM sp_activities WHERE id = '14700000-0000-0000-0000-0000000000c2'));
SELECT pg_temp.ok('a done activity cannot change', pg_temp.refused($q$UPDATE sp_activities SET outcome = 'changed' WHERE id = '14700000-0000-0000-0000-0000000000c2'$q$)
  AND pg_temp.refused($q$UPDATE sp_activities SET status = 'planned', outcome = NULL WHERE id = '14700000-0000-0000-0000-0000000000c2'$q$));
SELECT pg_temp.ok('a done or moved activity cannot be removed', pg_temp.refused($q$DELETE FROM sp_activities WHERE id = '14700000-0000-0000-0000-0000000000c2'$q$)
  AND pg_temp.refused($q$DELETE FROM sp_activities WHERE id = '14700000-0000-0000-0000-0000000000c1'$q$));
UPDATE sp_activities SET status = 'cancelled', outcome = 'Duplicate' WHERE id = '14700000-0000-0000-0000-0000000000c3';
SELECT pg_temp.ok('cancelled with reason', (SELECT status FROM sp_activities WHERE id = '14700000-0000-0000-0000-0000000000c3') = 'cancelled');
INSERT INTO sp_activities (id, lead_id, kind, due_on) VALUES ('14700000-0000-0000-0000-0000000000c4', '14700000-0000-0000-0000-0000000000a2', 'call', '2027-01-04');
DELETE FROM sp_activities WHERE id = '14700000-0000-0000-0000-0000000000c4';
SELECT pg_temp.ok('a planned, never moved activity can be removed', NOT EXISTS (SELECT 1 FROM sp_activities WHERE id = '14700000-0000-0000-0000-0000000000c4'));

-- challenges
INSERT INTO sp_challenges (id, lead_id, kind, detail) VALUES ('14700000-0000-0000-0000-0000000000d1', '14700000-0000-0000-0000-0000000000a1', 'price', 'Competitor quotes 9.5 per Wh');
INSERT INTO sp_challenges (id, lead_id, kind, detail, raised, admin_reply, status) VALUES ('14700000-0000-0000-0000-0000000000d2', '14700000-0000-0000-0000-0000000000a1', 'credit', 'Wants 60 days credit', true, 'self reply', 'resolved');
SELECT pg_temp.ok('challenge raised at once: stamped, open, no self reply', (SELECT raised_at IS NOT NULL AND status = 'open' AND admin_reply IS NULL FROM sp_challenges WHERE id = '14700000-0000-0000-0000-0000000000d2'));
UPDATE sp_challenges SET raised = true WHERE id = '14700000-0000-0000-0000-0000000000d1';
SELECT pg_temp.ok('raised later: stamped', (SELECT raised_at IS NOT NULL FROM sp_challenges WHERE id = '14700000-0000-0000-0000-0000000000d1'));
SELECT pg_temp.ok('salesperson cannot reply', pg_temp.refused($q$UPDATE sp_challenges SET admin_reply = 'ok' WHERE id = '14700000-0000-0000-0000-0000000000d1'$q$));
SELECT pg_temp.ok('raised stays raised and cannot be removed', pg_temp.refused($q$UPDATE sp_challenges SET raised = false WHERE id = '14700000-0000-0000-0000-0000000000d1'$q$)
  AND pg_temp.refused($q$DELETE FROM sp_challenges WHERE id = '14700000-0000-0000-0000-0000000000d1'$q$));

-- Bala sees nothing of Anu's and cannot write on her leads
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000147b2', false);
SELECT pg_temp.ok('Bala sees no activities, moves or challenges of Anu', (SELECT count(*) FROM sp_activities) = 0 AND (SELECT count(*) FROM sp_activity_reschedules) = 0 AND (SELECT count(*) FROM sp_challenges) = 0);
SELECT pg_temp.ok('Bala cannot add on Anu''s lead', pg_temp.refused($q$INSERT INTO sp_activities (lead_id, kind, due_on) VALUES ('14700000-0000-0000-0000-0000000000a1', 'call', '2027-01-03')$q$)
  AND pg_temp.refused($q$INSERT INTO sp_challenges (lead_id, kind, detail) VALUES ('14700000-0000-0000-0000-0000000000a1', 'price', 'x')$q$));
SELECT pg_temp.ok('Bala cannot reschedule Anu''s activity', pg_temp.refused($q$SELECT sp_reschedule_activity('14700000-0000-0000-0000-0000000000c1', '2027-01-15', 'mine now')$q$));

-- admin replies and resolves, sees everything, does not change activities
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000147a1', false);
SELECT pg_temp.ok('admin sees all', (SELECT count(*) FROM sp_activities) = 3 AND (SELECT count(*) FROM sp_challenges) = 2 AND (SELECT count(*) FROM sp_activity_reschedules) = 1);
UPDATE sp_challenges SET admin_reply = 'Offer 30 days with a post-dated cheque' WHERE id = '14700000-0000-0000-0000-0000000000d2';
SELECT pg_temp.ok('admin reply stamped', (SELECT replied_by = '00000000-0000-0000-0000-0000000147a1' AND replied_at IS NOT NULL FROM sp_challenges WHERE id = '14700000-0000-0000-0000-0000000000d2'));
SELECT pg_temp.ok('admin cannot rewrite the salesperson''s challenge', pg_temp.refused($q$UPDATE sp_challenges SET detail = 'other' WHERE id = '14700000-0000-0000-0000-0000000000d2'$q$));
UPDATE sp_challenges SET status = 'resolved' WHERE id = '14700000-0000-0000-0000-0000000000d2';
SELECT pg_temp.ok('resolved by admin, who and when', (SELECT resolved_by = '00000000-0000-0000-0000-0000000147a1' AND resolved_at IS NOT NULL FROM sp_challenges WHERE id = '14700000-0000-0000-0000-0000000000d2'));
UPDATE sp_activities SET kind = 'order' WHERE id = '14700000-0000-0000-0000-0000000000c1';
SELECT pg_temp.ok('admin does not change activities', (SELECT kind FROM sp_activities WHERE id = '14700000-0000-0000-0000-0000000000c1') = 'demo');

-- Anu: removing the goal keeps the activity (link cleared), deleting a lead takes its activities and challenges
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000147b1', false);
UPDATE sp_activities SET status = 'done', outcome = 'Demo given' WHERE id = '14700000-0000-0000-0000-0000000000c1';
DELETE FROM sp_goals WHERE id = '14700000-0000-0000-0000-0000000000f1';
SELECT pg_temp.ok('goal removed: done activity kept, goal link cleared', (SELECT goal_id IS NULL AND status = 'done' FROM sp_activities WHERE id = '14700000-0000-0000-0000-0000000000c1'));
SELECT pg_temp.ok('a goal link cannot be set on a closed activity', pg_temp.refused($q$UPDATE sp_activities SET goal_id = '14700000-0000-0000-0000-0000000000f1' WHERE id = '14700000-0000-0000-0000-0000000000c1'$q$));
DELETE FROM sp_leads WHERE id = '14700000-0000-0000-0000-0000000000a1';
SELECT pg_temp.ok('lead deleted with its activities, moves and challenges', NOT EXISTS (SELECT 1 FROM sp_activities WHERE lead_id = '14700000-0000-0000-0000-0000000000a1')
  AND (SELECT count(*) FROM sp_activity_reschedules) = 0 AND (SELECT count(*) FROM sp_challenges) = 0);
RESET ROLE;
SELECT pg_temp.ok('RLS on for the new tables', (SELECT bool_and(relrowsecurity) FROM pg_class WHERE relname IN ('sp_activities', 'sp_activity_reschedules', 'sp_challenges')));
