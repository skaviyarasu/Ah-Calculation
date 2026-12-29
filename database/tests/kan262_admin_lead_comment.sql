-- KAN-262 behaviour test: the sales admin's comment on a lead becomes the salesperson's activity due today,
-- closed only by their reply.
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
  ('00000000-0000-0000-0000-0000000262a1'),  -- admin
  ('00000000-0000-0000-0000-0000000262b1'),  -- sales: Anu
  ('00000000-0000-0000-0000-0000000262b2');  -- sales: Bala
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000262a1', 'admin'),
  ('00000000-0000-0000-0000-0000000262b1', 'sales'),
  ('00000000-0000-0000-0000-0000000262b2', 'sales');

GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
SET ROLE authenticated;

SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000262b1', false);
INSERT INTO sp_leads (id, name, phone, location) VALUES ('26200000-0000-0000-0000-0000000000a1', 'Ravi', '9000000262', 'Madurai');
SELECT pg_temp.ok('salesperson cannot write an admin comment', pg_temp.refused($q$INSERT INTO sp_activities (lead_id, kind, due_on, sent_by, comment) VALUES ('26200000-0000-0000-0000-0000000000a1', 'admin_comment', current_date, '00000000-0000-0000-0000-0000000262b1', 'hi')$q$));
SELECT pg_temp.ok('salesperson cannot call the send function', pg_temp.refused($q$SELECT sp_send_lead_comment('26200000-0000-0000-0000-0000000000a1', 'hi')$q$));

-- admin sends a comment on Anu's lead
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000262a1', false);
SELECT pg_temp.ok('empty comment refused', pg_temp.refused($q$SELECT sp_send_lead_comment('26200000-0000-0000-0000-0000000000a1', '  ')$q$));
SELECT pg_temp.ok('comment over 500 letters refused', pg_temp.refused(format('SELECT sp_send_lead_comment(%L, %L)', '26200000-0000-0000-0000-0000000000a1', repeat('x', 501))));
SELECT pg_temp.ok('unknown lead refused', pg_temp.refused($q$SELECT sp_send_lead_comment('26200000-0000-0000-0000-0000000000ff', 'hi')$q$));
CREATE TEMP TABLE sent AS SELECT sp_send_lead_comment('26200000-0000-0000-0000-0000000000a1', '  Call him today, he asked for a 48 V quote  ') AS id;
SELECT pg_temp.ok('comment is Anu''s planned activity due today (India), sender kept, trimmed',
  (SELECT owner_id = '00000000-0000-0000-0000-0000000262b1' AND kind = 'admin_comment' AND status = 'planned'
     AND due_on = (now() AT TIME ZONE 'Asia/Kolkata')::date AND sent_by = '00000000-0000-0000-0000-0000000262a1'
     AND comment = 'Call him today, he asked for a 48 V quote'
   FROM sp_activities WHERE id = (SELECT id FROM sent)));
SELECT pg_temp.ok('sending flag does not linger', coalesce(current_setting('sp.sending_comment', true), '') <> 'on');

-- Anu
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000262b1', false);
SELECT pg_temp.ok('Anu sees it', EXISTS (SELECT 1 FROM sp_activities WHERE id = (SELECT id FROM sent)));
SELECT pg_temp.ok('comment text cannot be changed', pg_temp.refused($q$UPDATE sp_activities SET comment = 'x' WHERE kind = 'admin_comment'$q$));
SELECT pg_temp.ok('kind cannot be changed', pg_temp.refused($q$UPDATE sp_activities SET kind = 'call', sent_by = NULL, comment = NULL WHERE kind = 'admin_comment'$q$));
SELECT pg_temp.ok('cannot be cancelled', pg_temp.refused($q$UPDATE sp_activities SET status = 'cancelled', outcome = 'no' WHERE kind = 'admin_comment'$q$));
SELECT pg_temp.ok('cannot be removed', pg_temp.refused($q$DELETE FROM sp_activities WHERE kind = 'admin_comment'$q$));
SELECT sp_reschedule_activity((SELECT id FROM sent), ((now() AT TIME ZONE 'Asia/Kolkata')::date + 1), 'Customer away today');
SELECT pg_temp.ok('can be moved with a reason', (SELECT reschedules = 1 FROM sp_activities WHERE id = (SELECT id FROM sent)));
UPDATE sp_activities SET status = 'done', outcome = 'Called, quote sent' WHERE id = (SELECT id FROM sent);
SELECT pg_temp.ok('closed by reply', (SELECT status = 'done' AND outcome = 'Called, quote sent' AND closed_at IS NOT NULL FROM sp_activities WHERE id = (SELECT id FROM sent)));

-- Bala sees nothing
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000262b2', false);
SELECT pg_temp.ok('another salesperson does not see it', NOT EXISTS (SELECT 1 FROM sp_activities WHERE id = (SELECT id FROM sent)));

-- admin reads the reply
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000262a1', false);
SELECT pg_temp.ok('admin reads the reply', (SELECT outcome FROM sp_activities WHERE id = (SELECT id FROM sent)) = 'Called, quote sent');
RESET ROLE;
