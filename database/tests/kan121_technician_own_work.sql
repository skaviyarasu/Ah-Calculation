-- KAN-121 behaviour test. Run on a scratch database after all migrations (see the PR for the steps):
--   (echo "BEGIN; SET LOCAL vs_test.scratch = 'yes';"; cat this file; echo ROLLBACK) | psql -At -q -v ON_ERROR_STOP=1   -> every line PASS
-- SCRATCH DATABASE ONLY: it inserts test users and job cards. Never run it on hosted Supabase.
-- Refuse to run anywhere but a scratch database: the runner sets vs_test.scratch (see the line above).
DO $$ BEGIN IF current_setting('vs_test.scratch', true) IS DISTINCT FROM 'yes' THEN
  RAISE EXCEPTION 'Test for a scratch database only: not run, nothing was changed. Never run tests on hosted Supabase.';
END IF; END $$;
SET client_min_messages = warning;

-- Test data (as postgres, RLS bypassed)
INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-0000000000a1'),  -- advisor
  ('00000000-0000-0000-0000-0000000000b1'),  -- technician 1
  ('00000000-0000-0000-0000-0000000000b2');  -- technician 2
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'service_advisor'),
  ('00000000-0000-0000-0000-0000000000b1', 'service_technician'),
  ('00000000-0000-0000-0000-0000000000b2', 'service_technician');
INSERT INTO vs_service_types (id, code, name) VALUES ('10000000-0000-0000-0000-000000000001', 'TST', 'Test service');
INSERT INTO vs_vehicles (id, reg_no) VALUES ('60000000-0000-0000-0000-000000000001', 'TN01AB1234');
INSERT INTO vs_technicians (id, name, user_id) VALUES
  ('20000000-0000-0000-0000-000000000001', 'Tech One', '00000000-0000-0000-0000-0000000000b1'),
  ('20000000-0000-0000-0000-000000000002', 'Tech Two', '00000000-0000-0000-0000-0000000000b2');
INSERT INTO vs_technician_service_types (technician_id, service_type_id) VALUES
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001');
INSERT INTO vs_job_cards (id, customer_name, customer_phone, service_type_id, vehicle_id, created_by) VALUES
  ('30000000-0000-0000-0000-000000000001', 'Customer One', '9000000001', '10000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1'),
  ('30000000-0000-0000-0000-000000000002', 'Customer Two', '9000000002', '10000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1');
INSERT INTO vs_job_card_problems (id, job_card_id, description, technician_id) VALUES
  ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'Brake noise', '20000000-0000-0000-0000-000000000001'),
  ('40000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000002', 'Battery low', '20000000-0000-0000-0000-000000000002');
INSERT INTO vs_job_card_checks (job_card_id, label) VALUES
  ('30000000-0000-0000-0000-000000000001', 'Check one'),
  ('30000000-0000-0000-0000-000000000002', 'Check two');
INSERT INTO vs_stages (id, service_type_id, name) VALUES ('70000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Repair');
INSERT INTO vs_deviation_reasons (id, name) VALUES ('50000000-0000-0000-0000-000000000001', 'Need help');

CREATE FUNCTION pg_temp.ok(label text, cond boolean) RETURNS text LANGUAGE sql AS $$ SELECT CASE WHEN cond THEN 'PASS ' ELSE 'FAIL ' END || label $$;

-- Supabase's default grants (the scratch database lacks them)
GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;

-- As technician 1
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
SELECT pg_temp.ok('tech: no view_job_cards', NOT vehicle_service_can('view_job_cards'));
SELECT pg_temp.ok('tech: has record_own_work', vehicle_service_can('record_own_work'));
SELECT pg_temp.ok('tech: reads no job cards directly', (SELECT count(*) FROM vs_job_cards) = 0);
SELECT pg_temp.ok('tech: reads no problems directly', (SELECT count(*) FROM vs_job_card_problems) = 0);
SELECT pg_temp.ok('tech: my board has only my card', jsonb_array_length(vs_my_board()) = 1
  AND vs_my_board() -> 0 -> 'card' ->> 'id' = '30000000-0000-0000-0000-000000000001');
SELECT pg_temp.ok('tech: board hides customer name and phone', (vs_my_board() -> 0 -> 'card' ->> 'customer_name') = ''
  AND (vs_my_board() -> 0 -> 'card' -> 'customer_phone') = 'null'::jsonb
  AND position('9000000001' IN vs_my_board()::text) = 0 AND position('Customer One' IN vs_my_board()::text) = 0);
SELECT pg_temp.ok('tech: board carries my problem', vs_my_board() -> 0 -> 'problems' -> 0 ->> 'description' = 'Brake noise');
SELECT pg_temp.ok('tech: sees only own technician row', (SELECT count(*) FROM vs_technicians) = 1);
SELECT pg_temp.ok('tech: sees service types (set-up list)', (SELECT count(*) FROM vs_service_types) > 0);
SELECT pg_temp.ok('tech: sees deviation reasons', (SELECT count(*) FROM vs_deviation_reasons) > 0);
SELECT pg_temp.ok('tech: checks only of own card', (SELECT count(*) FROM vs_job_card_checks) = 1);
SELECT pg_temp.ok('tech: labour runs', (SELECT count(*) FROM vs_technician_labour(now() - interval '1 day', now() + interval '1 day')) >= 0);
SELECT pg_temp.ok('tech: andon on own card', vs_raise_andon('30000000-0000-0000-0000-000000000001', NULL, '50000000-0000-0000-0000-000000000001', 'help') IS NOT NULL);
DO $$ BEGIN
  PERFORM vs_raise_andon('30000000-0000-0000-0000-000000000002', NULL, '50000000-0000-0000-0000-000000000001', 'x');
  RAISE NOTICE 'FAIL tech: andon on other card was allowed';
EXCEPTION WHEN raise_exception THEN
  RAISE WARNING 'PASS tech: andon on other card refused (%)', SQLERRM;
END $$;
SELECT pg_temp.ok('tech: can start own stage', vs_start_my_stage('40000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-000000000001') IS NOT NULL);

-- As the advisor
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
SELECT pg_temp.ok('advisor: still reads every job card', (SELECT count(*) FROM vs_job_cards) = 2);
SELECT pg_temp.ok('advisor: still sees customer phone', (SELECT customer_phone FROM vs_job_cards WHERE id = '30000000-0000-0000-0000-000000000001') = '9000000001');
SELECT pg_temp.ok('advisor: reads every technician', (SELECT count(*) FROM vs_technicians) = 2);
DO $$ BEGIN
  PERFORM vs_my_board();
  RAISE WARNING 'FAIL advisor: my board allowed without record_own_work';
EXCEPTION WHEN raise_exception THEN
  RAISE WARNING 'PASS advisor: my board refused without record_own_work';
END $$;

-- Technician 2 sees only their card
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
SELECT pg_temp.ok('tech 2: my board has only their card', jsonb_array_length(vs_my_board()) = 1
  AND vs_my_board() -> 0 -> 'card' ->> 'id' = '30000000-0000-0000-0000-000000000002');
SELECT pg_temp.ok('tech 2: does not see tech 1 stage logs', (SELECT count(*) FROM vs_job_card_stage_logs) = 0);
RESET ROLE;
