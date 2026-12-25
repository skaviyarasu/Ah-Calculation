-- KAN-241 behaviour test: spares checked before the quotation, "not available", hours required to schedule.
-- Run on a scratch database after all migrations:
--   (echo "BEGIN; SET LOCAL vs_test.scratch = 'yes';"; cat this file; echo ROLLBACK) | psql -At -q -v ON_ERROR_STOP=1   -> every line PASS
-- SCRATCH DATABASE ONLY: it inserts test users and job cards. Never run it on hosted Supabase.
DO $$ BEGIN IF current_setting('vs_test.scratch', true) IS DISTINCT FROM 'yes' THEN
  RAISE EXCEPTION 'Test for a scratch database only: not run, nothing was changed. Never run tests on hosted Supabase.';
END IF; END $$;
SET client_min_messages = warning;

INSERT INTO auth.users (id) VALUES ('00000000-0000-0000-0000-000000241a01');  -- advisor
INSERT INTO user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-000000241a01', 'service_advisor');
INSERT INTO vs_service_types (id, code, name) VALUES ('10000000-0000-0000-0000-000000000241', 'SPT', 'Spares test');
INSERT INTO vs_vehicles (id, reg_no) VALUES ('60000000-0000-0000-0000-000000000241', 'TN01SP0241');
INSERT INTO vs_technicians (id, name) VALUES ('20000000-0000-0000-0000-000000000241', 'Tech 241');
INSERT INTO vs_technician_service_types (technician_id, service_type_id) VALUES ('20000000-0000-0000-0000-000000000241', '10000000-0000-0000-0000-000000000241');
INSERT INTO vs_problem_types (id, service_type_id, name, standard_hours) VALUES
  ('40000000-0000-0000-0000-000000000241', '10000000-0000-0000-0000-000000000241', 'T241 with hours', 2),
  ('40000000-0000-0000-0000-000000000242', '10000000-0000-0000-0000-000000000241', 'T241 no hours', NULL);
INSERT INTO vs_job_cards (id, customer_name, customer_phone, service_type_id, vehicle_id, created_by) VALUES
  ('30000000-0000-0000-0000-000000000241', 'Spares A', '9000000241', '10000000-0000-0000-0000-000000000241', '60000000-0000-0000-0000-000000000241', '00000000-0000-0000-0000-000000241a01');
INSERT INTO vs_job_card_problems (id, job_card_id, description, problem_type_id, sort_order) VALUES
  ('50000000-0000-0000-0000-000000000241', '30000000-0000-0000-0000-000000000241', 'Has hours', '40000000-0000-0000-0000-000000000241', 1),
  ('50000000-0000-0000-0000-000000000242', '30000000-0000-0000-0000-000000000241', 'No hours', '40000000-0000-0000-0000-000000000242', 2);
INSERT INTO vs_job_card_quote_lines (job_card_id, problem_id, kind, description, quantity, unit_price, gst_pct, created_by)
  VALUES ('30000000-0000-0000-0000-000000000241', '50000000-0000-0000-0000-000000000241', 'labour', 'Labour', 2, 500, 18, '00000000-0000-0000-0000-000000241a01');
SELECT set_config('vehicle_service.status_change', 'on', false);
UPDATE vs_job_cards SET phase = 'quotation' WHERE id = '30000000-0000-0000-0000-000000000241';
SELECT set_config('vehicle_service.status_change', 'off', false);

CREATE FUNCTION pg_temp.ok(label text, cond boolean) RETURNS text LANGUAGE sql AS $$ SELECT CASE WHEN cond THEN 'PASS ' ELSE 'FAIL ' END || label $$;
CREATE FUNCTION pg_temp.err(sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN EXECUTE sql; RETURN NULL; EXCEPTION WHEN OTHERS THEN RETURN SQLERRM; END $$;
GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000241a01', false);

WITH u AS (UPDATE vs_job_card_problems SET spares_state = 'not_available' WHERE id = '50000000-0000-0000-0000-000000000242' RETURNING 1)
SELECT pg_temp.ok('not_available is an allowed spares state', (SELECT count(*) FROM u) = 1);
SELECT pg_temp.ok('an unknown spares state is refused',
  pg_temp.err($q$UPDATE vs_job_card_problems SET spares_state = 'lost' WHERE id = '50000000-0000-0000-0000-000000000242'$q$) LIKE '%spares_state_check%');
SELECT pg_temp.ok('issue refused while spares are not checked',
  pg_temp.err($q$SELECT vs_issue_quotation('30000000-0000-0000-0000-000000000241', now() + interval '3 days', NULL)$q$) LIKE 'Check the spares of every problem first (1 not checked)%');
UPDATE vs_job_card_problems SET spares_state = 'to_order', spares_eta = now() + interval '2 days' WHERE id = '50000000-0000-0000-0000-000000000241';
SELECT pg_temp.ok('to_order may carry an expected date', (SELECT spares_eta IS NOT NULL FROM vs_job_card_problems WHERE id = '50000000-0000-0000-0000-000000000241'));
SELECT pg_temp.ok('issue works once every problem is checked',
  pg_temp.err($q$SELECT vs_issue_quotation('30000000-0000-0000-0000-000000000241', now() + interval '3 days', NULL)$q$) IS NULL);
SELECT pg_temp.ok('quotation snapshot keeps the availability',
  (SELECT problems -> 0 ->> 'spares_state' = 'to_order' AND problems -> 0 ->> 'spares_eta' IS NOT NULL AND problems -> 1 ->> 'spares_state' = 'not_available'
     FROM vs_job_card_quotations WHERE job_card_id = '30000000-0000-0000-0000-000000000241'));
RESET ROLE;

-- After approval, in planning
SELECT set_config('vehicle_service.approval', 'on', false);
UPDATE vs_job_card_problems SET approval = 'approved' WHERE job_card_id = '30000000-0000-0000-0000-000000000241';
SELECT set_config('vehicle_service.approval', 'off', false);
SELECT set_config('vehicle_service.status_change', 'on', false);
UPDATE vs_job_cards SET phase = 'planning' WHERE id = '30000000-0000-0000-0000-000000000241';
SELECT set_config('vehicle_service.status_change', 'off', false);
UPDATE vs_job_card_problems SET estimated_hours = NULL WHERE id = '50000000-0000-0000-0000-000000000242';
SET ROLE authenticated;
SELECT pg_temp.ok('default estimate came from the standard hours', (SELECT estimated_hours = 2 FROM vs_job_card_problems WHERE id = '50000000-0000-0000-0000-000000000241'));
SELECT pg_temp.ok('schedule refused without hours',
  pg_temp.err($q$SELECT vs_schedule_problem('50000000-0000-0000-0000-000000000242', '20000000-0000-0000-0000-000000000241', now() + interval '5 days', now() + interval '5 days 2 hours')$q$) LIKE 'Enter the hours for this problem first%');
UPDATE vs_job_card_problems SET estimated_hours = 1 WHERE id = '50000000-0000-0000-0000-000000000242';
SELECT pg_temp.ok('schedule refused while spares are not available',
  pg_temp.err($q$SELECT vs_schedule_problem('50000000-0000-0000-0000-000000000242', '20000000-0000-0000-0000-000000000241', now() + interval '5 days', now() + interval '5 days 1 hour')$q$) LIKE 'The spares are not available%');
SELECT pg_temp.ok('schedule refused while spares are only to order',
  pg_temp.err($q$SELECT vs_schedule_problem('50000000-0000-0000-0000-000000000241', '20000000-0000-0000-0000-000000000241', now() + interval '5 days', now() + interval '5 days 2 hours')$q$) LIKE 'Check or order the spares first%');
UPDATE vs_job_card_problems SET spares_state = 'ordered' WHERE id = '50000000-0000-0000-0000-000000000241';
SELECT pg_temp.ok('schedule works with hours and spares ordered (after the date)',
  pg_temp.err($q$SELECT vs_schedule_problem('50000000-0000-0000-0000-000000000241', '20000000-0000-0000-0000-000000000241', now() + interval '5 days', now() + interval '5 days 2 hours')$q$) IS NULL);
SELECT pg_temp.ok('not ready to start while a part is not available', vs_job_card_not_ready('30000000-0000-0000-0000-000000000241') = 2);
RESET ROLE;
