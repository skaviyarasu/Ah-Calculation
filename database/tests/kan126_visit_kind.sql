-- KAN-126 behaviour test: vehicle service visit kinds (general service package / problem attending only / field service).
-- Run on a scratch database after all migrations:
--   (echo "BEGIN; SET LOCAL vs_test.scratch = 'yes';"; cat this file; echo ROLLBACK) | psql -At -q -v ON_ERROR_STOP=1   -> every line PASS
-- SCRATCH DATABASE ONLY: it inserts test users, units and job cards. Never run it on hosted Supabase.
-- Refuse to run anywhere but a scratch database: the runner sets vs_test.scratch (see the line above).
DO $$ BEGIN IF current_setting('vs_test.scratch', true) IS DISTINCT FROM 'yes' THEN
  RAISE EXCEPTION 'Test for a scratch database only: not run, nothing was changed. Never run tests on hosted Supabase.';
END IF; END $$;
SET client_min_messages = warning;

-- Test data (as postgres, RLS bypassed)
INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-0000000000a1'),  -- advisor
  ('00000000-0000-0000-0000-0000000000b1');  -- technician
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'service_advisor'),
  ('00000000-0000-0000-0000-0000000000b1', 'service_technician');
INSERT INTO vs_service_types (id, code, name, needs_vehicle, needs_serial, uses_visit_kinds) VALUES
  ('10000000-0000-0000-0000-000000000001', 'TVS', 'Test vehicle service', false, true, true),
  ('10000000-0000-0000-0000-000000000002', 'TES', 'Test electronics', false, true, false);
INSERT INTO vs_units (id, tag_no, kind) VALUES ('60000000-0000-0000-0000-000000000001', 'U-1', 'other');
INSERT INTO vs_problem_types (id, service_type_id, name, labour_charge, is_package) VALUES
  ('90000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'General service package', 999.00, true),
  ('90000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Brake fault', NULL, false);
INSERT INTO vs_checklist_items (id, service_type_id, label, visit_kinds, sort_order) VALUES
  ('50000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', 'All visits', NULL, 10),
  ('50000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000001', 'General only', ARRAY['general'], 20),
  ('50000000-0000-0000-0000-00000000000c', '10000000-0000-0000-0000-000000000001', 'Safety (general + problem)', ARRAY['general', 'problem'], 30),
  ('50000000-0000-0000-0000-00000000000d', '10000000-0000-0000-0000-000000000001', 'Field only', ARRAY['field'], 40);

CREATE FUNCTION pg_temp.ok(label text, cond boolean) RETURNS text LANGUAGE sql AS $$ SELECT CASE WHEN cond THEN 'PASS ' ELSE 'FAIL ' END || label $$;
-- Labels of a card's general checks, in order (as the owner, whoever is signed in).
CREATE FUNCTION pg_temp.checks(card text) RETURNS text LANGUAGE sql SECURITY DEFINER AS $$
  SELECT string_agg(label, ' | ' ORDER BY sort_order) FROM vs_job_card_checks WHERE job_card_id = card::uuid AND problem_id IS NULL $$;
CREATE FUNCTION pg_temp.packages(card text) RETURNS bigint LANGUAGE sql SECURITY DEFINER AS $$
  SELECT count(*) FROM vs_job_card_problems WHERE job_card_id = card::uuid AND problem_type_id = '90000000-0000-0000-0000-000000000001' $$;

-- Set-up rules.
DO $$ BEGIN
  INSERT INTO vs_problem_types (service_type_id, name, is_package) VALUES ('10000000-0000-0000-0000-000000000001', 'Second package', true);
  RAISE WARNING 'FAIL two packages for one service type';
EXCEPTION WHEN unique_violation THEN RAISE WARNING 'PASS one package per service type';
END $$;
DO $$ BEGIN
  INSERT INTO vs_checklist_items (service_type_id, label, visit_kinds) VALUES ('10000000-0000-0000-0000-000000000001', 'Bad', ARRAY['shop']);
  RAISE WARNING 'FAIL unknown visit kind accepted';
EXCEPTION WHEN check_violation THEN RAISE WARNING 'PASS unknown visit kind refused';
END $$;
DO $$ BEGIN
  INSERT INTO vs_checklist_items (service_type_id, label, visit_kinds) VALUES ('10000000-0000-0000-0000-000000000001', 'Empty', ARRAY[]::text[]);
  RAISE WARNING 'FAIL empty visit kinds accepted';
EXCEPTION WHEN check_violation THEN RAISE WARNING 'PASS empty visit kinds refused (null = every visit)';
END $$;
DO $$ BEGIN
  INSERT INTO vs_checklist_items (problem_type_id, label, visit_kinds) VALUES ('90000000-0000-0000-0000-000000000002', 'Type check', ARRAY['general']);
  RAISE WARNING 'FAIL visit kinds on a problem type checklist';
EXCEPTION WHEN check_violation THEN RAISE WARNING 'PASS visit kinds only on the general checklist';
END $$;
SELECT pg_temp.ok('migration: Vehicle service uses visit kinds with a package type',
  (SELECT uses_visit_kinds FROM vs_service_types WHERE code = 'VS')
  AND EXISTS (SELECT 1 FROM vs_problem_types p JOIN vs_service_types t ON t.id = p.service_type_id WHERE t.code = 'VS' AND p.is_package));

-- Supabase's default grants (the scratch database lacks them)
GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);

-- New job cards.
DO $$ BEGIN
  INSERT INTO vs_job_cards (customer_name, service_type_id, unit_id) VALUES ('C', '10000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001');
  RAISE WARNING 'FAIL vehicle service card without a visit kind';
EXCEPTION WHEN raise_exception THEN RAISE WARNING 'PASS visit kind required (%)', SQLERRM;
END $$;
DO $$ BEGIN
  INSERT INTO vs_job_cards (customer_name, service_type_id, unit_id, visit_kind) VALUES ('C', '10000000-0000-0000-0000-000000000002', '60000000-0000-0000-0000-000000000001', 'general');
  RAISE WARNING 'FAIL visit kind on electronics';
EXCEPTION WHEN raise_exception THEN RAISE WARNING 'PASS no visit kind on types without them (%)', SQLERRM;
END $$;
INSERT INTO vs_job_cards (id, customer_name, service_type_id, unit_id, visit_kind) VALUES
  ('30000000-0000-0000-0000-000000000001', 'General', '10000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', 'general'),
  ('30000000-0000-0000-0000-000000000002', 'Problem', '10000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', 'problem');
INSERT INTO vs_job_cards (id, customer_name, service_type_id, unit_id) VALUES
  ('30000000-0000-0000-0000-000000000003', 'Electronics', '10000000-0000-0000-0000-000000000002', '60000000-0000-0000-0000-000000000001');
SELECT pg_temp.ok('general service: its checks', pg_temp.checks('30000000-0000-0000-0000-000000000001') = 'All visits | General only | Safety (general + problem)');
SELECT pg_temp.ok('general service: package added once', pg_temp.packages('30000000-0000-0000-0000-000000000001') = 1);
SELECT pg_temp.ok('package problem named after the type, first',
  (SELECT description = 'General service package' AND sort_order = 0 FROM vs_job_card_problems WHERE job_card_id = '30000000-0000-0000-0000-000000000001'));
SELECT pg_temp.ok('problem attending only: short list, no package',
  pg_temp.checks('30000000-0000-0000-0000-000000000002') = 'All visits | Safety (general + problem)' AND pg_temp.packages('30000000-0000-0000-0000-000000000002') = 0);
SELECT pg_temp.ok('electronics card unchanged (no visit kind)', (SELECT visit_kind IS NULL FROM vs_job_cards WHERE id = '30000000-0000-0000-0000-000000000003'));

-- Changing the visit kind.
DO $$ BEGIN
  UPDATE vs_job_cards SET visit_kind = 'field' WHERE id = '30000000-0000-0000-0000-000000000001';
  RAISE WARNING 'FAIL visit kind changed by a plain update';
EXCEPTION WHEN raise_exception THEN RAISE WARNING 'PASS visit kind changes only with vs_set_visit_kind (%)', SQLERRM;
END $$;
UPDATE vs_job_card_checks SET result = 'ok' WHERE job_card_id = '30000000-0000-0000-0000-000000000001' AND label = 'General only';
SELECT vs_set_visit_kind('30000000-0000-0000-0000-000000000001', 'problem');
SELECT pg_temp.ok('to problem only: answered check stays, package goes',
  pg_temp.checks('30000000-0000-0000-0000-000000000001') = 'All visits | General only | Safety (general + problem)'
  AND pg_temp.packages('30000000-0000-0000-0000-000000000001') = 0);
UPDATE vs_job_cards SET site_address = 'Site' WHERE id = '30000000-0000-0000-0000-000000000001';  -- KAN-127: field needs an address
SELECT vs_set_visit_kind('30000000-0000-0000-0000-000000000001', 'field');
SELECT pg_temp.ok('to field: unanswered safety check goes, field check comes',
  pg_temp.checks('30000000-0000-0000-0000-000000000001') = 'All visits | General only | Field only');
SELECT vs_set_visit_kind('30000000-0000-0000-0000-000000000001', 'general');
SELECT pg_temp.ok('back to general: package back, no duplicate checks',
  pg_temp.checks('30000000-0000-0000-0000-000000000001') = 'All visits | General only | Safety (general + problem)'
  AND pg_temp.packages('30000000-0000-0000-0000-000000000001') = 1);
SELECT pg_temp.ok('visit kind saved', (SELECT visit_kind FROM vs_job_cards WHERE id = '30000000-0000-0000-0000-000000000001') = 'general');
DO $$ BEGIN
  PERFORM vs_set_visit_kind('30000000-0000-0000-0000-000000000003', 'general');
  RAISE WARNING 'FAIL visit kind set on electronics';
EXCEPTION WHEN raise_exception THEN RAISE WARNING 'PASS not on types without visit kinds (%)', SQLERRM;
END $$;

-- Work recorded on the package keeps it (before approval, work means logged time).
RESET ROLE;
INSERT INTO vs_stages (id, service_type_id, name) VALUES ('70000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Wash');
INSERT INTO vs_technicians (id, name) VALUES ('20000000-0000-0000-0000-000000000001', 'Tech One');
INSERT INTO vs_technician_service_types (technician_id, service_type_id) VALUES ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001');
INSERT INTO vs_job_card_stage_logs (job_card_id, stage_id, problem_id, technician_id, started_at, ended_at)
SELECT job_card_id, '70000000-0000-0000-0000-000000000001', id, '20000000-0000-0000-0000-000000000001', now() - interval '1 hour', now()
  FROM vs_job_card_problems
 WHERE job_card_id = '30000000-0000-0000-0000-000000000001' AND problem_type_id = '90000000-0000-0000-0000-000000000001';
SET ROLE authenticated;
DO $$ BEGIN
  PERFORM vs_set_visit_kind('30000000-0000-0000-0000-000000000001', 'problem');
  RAISE WARNING 'FAIL package with work recorded removed';
EXCEPTION WHEN raise_exception THEN RAISE WARNING 'PASS package with work recorded is kept (%)', SQLERRM;
END $$;

-- Technicians cannot change it.
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
DO $$ BEGIN
  PERFORM vs_set_visit_kind('30000000-0000-0000-0000-000000000002', 'general');
  RAISE WARNING 'FAIL technician changed the visit kind';
EXCEPTION WHEN raise_exception THEN RAISE WARNING 'PASS only the service advisor (%)', SQLERRM;
END $$;
RESET ROLE;

-- Only in Inspection.
SELECT set_config('vehicle_service.status_change', 'on', true);
UPDATE vs_job_cards SET phase = 'quotation' WHERE id = '30000000-0000-0000-0000-000000000002';
SELECT set_config('vehicle_service.status_change', 'off', true);
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
DO $$ BEGIN
  PERFORM vs_set_visit_kind('30000000-0000-0000-0000-000000000002', 'general');
  RAISE WARNING 'FAIL visit kind changed after Inspection';
EXCEPTION WHEN raise_exception THEN RAISE WARNING 'PASS only in Inspection (%)', SQLERRM;
END $$;
RESET ROLE;

-- Comebacks: a repeat general service is not a comeback; a repeat fault still is.
INSERT INTO vs_job_card_problems (job_card_id, description, problem_type_id) VALUES
  ('30000000-0000-0000-0000-000000000001', 'Brakes weak', '90000000-0000-0000-0000-000000000002');
SELECT set_config('vehicle_service.approval', 'on', true), set_config('vehicle_service.status_change', 'on', true);
UPDATE vs_job_card_problems SET approval = 'approved' WHERE job_card_id = '30000000-0000-0000-0000-000000000001';
UPDATE vs_job_cards SET received_at = now() - interval '10 days', delivered_at = now() - interval '5 days' WHERE id = '30000000-0000-0000-0000-000000000001';
SELECT set_config('vehicle_service.approval', 'off', true), set_config('vehicle_service.status_change', 'off', true);
INSERT INTO vs_job_cards (id, customer_name, service_type_id, unit_id, visit_kind) VALUES
  ('30000000-0000-0000-0000-000000000004', 'Again', '10000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', 'general');
INSERT INTO vs_job_card_problems (job_card_id, description, problem_type_id) VALUES
  ('30000000-0000-0000-0000-000000000004', 'Brakes weak again', '90000000-0000-0000-0000-000000000002');
SELECT pg_temp.ok('repeat package is not a comeback',
  (SELECT comeback_state IS NULL FROM vs_job_card_problems WHERE job_card_id = '30000000-0000-0000-0000-000000000004' AND problem_type_id = '90000000-0000-0000-0000-000000000001'));
SELECT pg_temp.ok('repeat fault is still a comeback',
  (SELECT comeback_state = 'suggested' FROM vs_job_card_problems WHERE job_card_id = '30000000-0000-0000-0000-000000000004' AND problem_type_id = '90000000-0000-0000-0000-000000000002'));
