-- KAN-125 behaviour test: general checks with an action (e.g. battery not full -> charge it).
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
  ('00000000-0000-0000-0000-0000000000b1'),  -- technician 1 (inspects)
  ('00000000-0000-0000-0000-0000000000b2');  -- technician 2 (checks quality)
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'service_advisor'),
  ('00000000-0000-0000-0000-0000000000b1', 'service_technician'),
  ('00000000-0000-0000-0000-0000000000b2', 'service_technician');
INSERT INTO vs_service_types (id, code, name, needs_vehicle, needs_serial)
VALUES ('10000000-0000-0000-0000-000000000001', 'TVS', 'Test vehicle service', false, true);
INSERT INTO vs_units (id, tag_no, kind) VALUES ('60000000-0000-0000-0000-000000000001', 'U-BAT-1', 'battery_pack');
INSERT INTO vs_stages (id, service_type_id, name, inspection_stage) VALUES
  ('70000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Inspection', true);
INSERT INTO vs_technicians (id, name, user_id) VALUES
  ('20000000-0000-0000-0000-000000000001', 'Tech One', '00000000-0000-0000-0000-0000000000b1'),
  ('20000000-0000-0000-0000-000000000002', 'Tech Two', '00000000-0000-0000-0000-0000000000b2');
INSERT INTO vs_technician_service_types (technician_id, service_type_id) VALUES
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001');
INSERT INTO vs_checklist_items (id, service_type_id, label, action_label, sort_order) VALUES
  ('50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Tyre condition', NULL, 10),
  ('50000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Battery charge level', 'Charge the battery', 20),
  ('50000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 'Brakes clean', 'Clean the brakes', 30);

CREATE FUNCTION pg_temp.ok(label text, cond boolean) RETURNS text LANGUAGE sql AS $$ SELECT CASE WHEN cond THEN 'PASS ' ELSE 'FAIL ' END || label $$;
-- SECURITY DEFINER: finds the check whoever is signed in (row-level security would hide it from technician 2).
CREATE FUNCTION pg_temp.chk(item text) RETURNS uuid LANGUAGE sql SECURITY DEFINER AS $$
  SELECT id FROM vs_job_card_checks WHERE job_card_id = '30000000-0000-0000-0000-000000000001' AND checklist_item_id = item::uuid $$;

-- Technicians cannot read job card rows (KAN-121), so the test reads this one as the owner.
CREATE FUNCTION pg_temp.inspection_done() RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$
  SELECT inspection_done_at IS NOT NULL FROM vs_job_cards WHERE id = '30000000-0000-0000-0000-000000000001' $$;

-- Set-up rules on checklist items.
DO $$ BEGIN
  INSERT INTO vs_checklist_items (problem_type_id, label, action_label)
  SELECT id, 'Problem check', 'Do something' FROM vs_problem_types WHERE service_type_id = '10000000-0000-0000-0000-000000000001' LIMIT 1;
  RAISE WARNING 'FAIL action on a problem type checklist accepted';
EXCEPTION WHEN check_violation THEN
  RAISE WARNING 'PASS actions only on the general checklist';
END $$;
DO $$ BEGIN
  INSERT INTO vs_checklist_items (service_type_id, label, action_label) VALUES ('10000000-0000-0000-0000-000000000001', 'Blank action', '  ');
  RAISE WARNING 'FAIL blank action accepted';
EXCEPTION WHEN check_violation THEN
  RAISE WARNING 'PASS blank action refused';
END $$;

-- A new job card copies the actions with its checks.
INSERT INTO vs_job_cards (id, customer_name, service_type_id, unit_id, created_by, inspection_technician_id) VALUES
  ('30000000-0000-0000-0000-000000000001', 'Customer One', '10000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-000000000001');
SELECT pg_temp.ok('three general checks copied', (SELECT count(*) FROM vs_job_card_checks WHERE job_card_id = '30000000-0000-0000-0000-000000000001') = 3);
SELECT pg_temp.ok('action copied with the check', (SELECT action_label FROM vs_job_card_checks WHERE id = pg_temp.chk('50000000-0000-0000-0000-000000000002')) = 'Charge the battery');
SELECT pg_temp.ok('plain check has no action', (SELECT action_label IS NULL FROM vs_job_card_checks WHERE id = pg_temp.chk('50000000-0000-0000-0000-000000000001')));
DO $$ BEGIN
  UPDATE vs_job_card_checks SET result = 'action_done' WHERE id = pg_temp.chk('50000000-0000-0000-0000-000000000001');
  RAISE WARNING 'FAIL action result stored on a plain check';
EXCEPTION WHEN check_violation THEN
  RAISE WARNING 'PASS action results only on a check with an action';
END $$;

-- Supabase's default grants (the scratch database lacks them)
GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;

-- Technician 1 runs the inspection on My work.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
SELECT pg_temp.ok('tech starts the inspection', vs_start_my_inspection('30000000-0000-0000-0000-000000000001') IS NOT NULL);
DO $$ BEGIN
  PERFORM vs_answer_my_check(pg_temp.chk('50000000-0000-0000-0000-000000000001'), 'action_pending', NULL);
  RAISE WARNING 'FAIL action answer accepted on a plain check';
EXCEPTION WHEN raise_exception THEN
  RAISE WARNING 'PASS plain check keeps OK / Not OK / N/A (%)', SQLERRM;
END $$;
SELECT vs_answer_my_check(pg_temp.chk('50000000-0000-0000-0000-000000000001'), 'ok', NULL);
DO $$ BEGIN
  PERFORM vs_answer_my_check(pg_temp.chk('50000000-0000-0000-0000-000000000002'), 'not_ok', '');
  RAISE WARNING 'FAIL couldn''t do it accepted without a reason';
EXCEPTION WHEN raise_exception THEN
  RAISE WARNING 'PASS couldn''t do it needs a reason (%)', SQLERRM;
END $$;
SELECT vs_answer_my_check(pg_temp.chk('50000000-0000-0000-0000-000000000002'), 'action_pending', 'Put on charge at 40%');
SELECT vs_answer_my_check(pg_temp.chk('50000000-0000-0000-0000-000000000003'), 'action_pending', NULL);
SELECT vs_finish_my_inspection('30000000-0000-0000-0000-000000000001');
SELECT pg_temp.ok('started action counts as answered: inspection finished', pg_temp.inspection_done());
SELECT pg_temp.ok('tech sees own started actions',
  (SELECT count(*) FROM vs_job_card_checks WHERE result = 'action_pending' AND technician_id = '20000000-0000-0000-0000-000000000001') = 2);

-- Technician 2 cannot finish technician 1's action.
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
DO $$ BEGIN
  PERFORM vs_finish_my_action(pg_temp.chk('50000000-0000-0000-0000-000000000002'), true, NULL);
  RAISE WARNING 'FAIL another technician finished the action';
EXCEPTION WHEN raise_exception THEN
  RAISE WARNING 'PASS only the technician who started it (%)', SQLERRM;
END $$;

-- After the inspection, technician 1 reports the brakes could not be cleaned.
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
DO $$ BEGIN
  PERFORM vs_finish_my_action(pg_temp.chk('50000000-0000-0000-0000-000000000003'), false, ' ');
  RAISE WARNING 'FAIL not done accepted without a reason';
EXCEPTION WHEN raise_exception THEN
  RAISE WARNING 'PASS not done needs a reason (%)', SQLERRM;
END $$;
SELECT vs_finish_my_action(pg_temp.chk('50000000-0000-0000-0000-000000000003'), false, 'Brake pads worn out');
DO $$ BEGIN
  PERFORM vs_finish_my_action(pg_temp.chk('50000000-0000-0000-0000-000000000001'), true, NULL);
  RAISE WARNING 'FAIL finished an action that was not started';
EXCEPTION WHEN raise_exception THEN
  RAISE WARNING 'PASS only a started action can be finished (%)', SQLERRM;
END $$;
RESET ROLE;
SELECT pg_temp.ok('not done becomes Not OK with the reason',
  (SELECT result = 'not_ok' AND notes = 'Brake pads worn out' FROM vs_job_card_checks WHERE id = pg_temp.chk('50000000-0000-0000-0000-000000000003')));

-- The advisor raises it as a problem, as for any Not OK check.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
SELECT pg_temp.ok('advisor raises the Not OK action as a problem', vs_raise_problem_from_check(pg_temp.chk('50000000-0000-0000-0000-000000000003')) IS NOT NULL);
RESET ROLE;

-- The work is done (approved and fixed by tech 1); the battery is still charging.
SELECT set_config('vehicle_service.approval', 'on', true), set_config('vehicle_service.status_change', 'on', true);
UPDATE vs_job_card_problems SET approval = 'approved', status = 'fixed', technician_id = '20000000-0000-0000-0000-000000000001'
 WHERE job_card_id = '30000000-0000-0000-0000-000000000001';
UPDATE vs_job_cards SET phase = 'in_service' WHERE id = '30000000-0000-0000-0000-000000000001';
SELECT set_config('vehicle_service.approval', 'off', true), set_config('vehicle_service.status_change', 'off', true);

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
DO $$ BEGIN
  PERFORM vs_record_quality_check('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002',
    (SELECT jsonb_agg(jsonb_build_object('problem_id', id, 'fixed', true, 'test_result', 'passed')) FROM vs_job_card_problems WHERE job_card_id = '30000000-0000-0000-0000-000000000001'), NULL);
  RAISE WARNING 'FAIL quality check recorded while the battery is charging';
EXCEPTION WHEN raise_exception THEN
  RAISE WARNING 'PASS a running action holds the quality check (%)', SQLERRM;
END $$;
DO $$ BEGIN
  PERFORM vs_complete_job_card('30000000-0000-0000-0000-000000000001');
  RAISE WARNING 'FAIL completed while the battery is charging';
EXCEPTION WHEN raise_exception THEN
  RAISE WARNING 'PASS a running action holds completion (%)', SQLERRM;
END $$;

-- Charging finished: technician 1 marks it done on My work; then quality check and completion go through.
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
SELECT vs_finish_my_action(pg_temp.chk('50000000-0000-0000-0000-000000000002'), true, NULL);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
SELECT pg_temp.ok('quality check passes once the action is done',
  vs_record_quality_check('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002',
    (SELECT jsonb_agg(jsonb_build_object('problem_id', id, 'fixed', true, 'test_result', 'passed')) FROM vs_job_card_problems WHERE job_card_id = '30000000-0000-0000-0000-000000000001'), NULL));
SELECT vs_complete_job_card('30000000-0000-0000-0000-000000000001');
RESET ROLE;
SELECT pg_temp.ok('action done kept, with its note',
  (SELECT result = 'action_done' AND notes = 'Put on charge at 40%' FROM vs_job_card_checks WHERE id = pg_temp.chk('50000000-0000-0000-0000-000000000002')));
SELECT pg_temp.ok('job card completed', (SELECT status FROM vs_job_cards WHERE id = '30000000-0000-0000-0000-000000000001') = 'completed');
