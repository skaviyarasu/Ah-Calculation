-- Checklist questions behaviour test: Yes / No questions and the photo of a failed check.
-- Run on a scratch database after all migrations:
--   (echo "BEGIN; SET LOCAL vs_test.scratch = 'yes';"; cat this file; echo ROLLBACK) | psql -At -q -v ON_ERROR_STOP=1   -> every line PASS
-- SCRATCH DATABASE ONLY: it inserts test users, units and job cards. Never run it on hosted Supabase.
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
INSERT INTO vs_problem_types (id, service_type_id, name) VALUES ('80000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'No start');
INSERT INTO vs_checklist_items (id, service_type_id, problem_type_id, label, answer_format, problem_answer, photo_when_not_ok, sort_order) VALUES
  ('50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', NULL, 'Case clean', 'ok', NULL, false, 10),
  ('50000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', NULL, 'Is there water inside?', 'yes_no', 'yes', true, 20),
  ('50000000-0000-0000-0000-000000000003', NULL, '80000000-0000-0000-0000-000000000001', 'Does the fuse work?', 'yes_no', 'no', false, 10);

CREATE FUNCTION pg_temp.ok(label text, cond boolean) RETURNS text LANGUAGE sql AS $$ SELECT CASE WHEN cond THEN 'PASS ' ELSE 'FAIL ' END || label $$;
-- SECURITY DEFINER: reads whoever is signed in.
CREATE FUNCTION pg_temp.chk(item integer) RETURNS vs_job_card_checks LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT * FROM vs_job_card_checks WHERE job_card_id = '30000000-0000-0000-0000-000000000001' AND checklist_item_id = ('50000000-0000-0000-0000-00000000000' || item)::uuid $$;
CREATE FUNCTION pg_temp.photo(item integer) RETURNS text LANGUAGE sql AS $$
  SELECT '30000000-0000-0000-0000-000000000001/' || (pg_temp.chk(item)).id || '/90000000-0000-0000-0000-000000000001.jpg' $$;
CREATE FUNCTION pg_temp.refused(label text, statement text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE statement;
  RETURN 'FAIL accepted: ' || label;
EXCEPTION WHEN raise_exception OR check_violation THEN RETURN 'PASS refused: ' || label || ' (' || SQLERRM || ')';
END $$;
CREATE FUNCTION pg_temp.sign_in(who text) RETURNS text LANGUAGE sql AS $$ SELECT NULLIF(set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || who, false), '00000000-0000-0000-0000-0000000000' || who) $$;

SELECT pg_temp.refused('question without the problem answer', $$INSERT INTO vs_checklist_items (service_type_id, label, answer_format) VALUES ('10000000-0000-0000-0000-000000000001', 'x', 'yes_no')$$);
SELECT pg_temp.refused('unknown answer format', $$INSERT INTO vs_checklist_items (service_type_id, label, answer_format) VALUES ('10000000-0000-0000-0000-000000000001', 'x', 'number')$$);
SELECT pg_temp.refused('question with an action', $$INSERT INTO vs_checklist_items (service_type_id, label, answer_format, problem_answer, action_label) VALUES ('10000000-0000-0000-0000-000000000001', 'x', 'yes_no', 'no', 'Charge')$$);
SELECT pg_temp.refused('photo with an action', $$INSERT INTO vs_checklist_items (service_type_id, label, photo_when_not_ok, action_label) VALUES ('10000000-0000-0000-0000-000000000001', 'x', true, 'Charge')$$);

INSERT INTO vs_job_cards (id, customer_name, service_type_id, unit_id, created_by, inspection_technician_id) VALUES
  ('30000000-0000-0000-0000-000000000001', 'Customer One', '10000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-000000000001');
INSERT INTO vs_job_card_problems (job_card_id, description, source, problem_type_id) VALUES ('30000000-0000-0000-0000-000000000001', 'No start', 'customer', '80000000-0000-0000-0000-000000000001');
SELECT pg_temp.ok('question and photo rule copied (general)', (pg_temp.chk(2)).answer_format = 'yes_no' AND (pg_temp.chk(2)).problem_answer = 'yes' AND (pg_temp.chk(2)).photo_when_not_ok);
SELECT pg_temp.ok('question copied (problem type)', (pg_temp.chk(3)).answer_format = 'yes_no' AND (pg_temp.chk(3)).problem_answer = 'no' AND NOT (pg_temp.chk(3)).photo_when_not_ok);
SELECT pg_temp.ok('plain check stays OK / Not OK', (pg_temp.chk(1)).answer_format = 'ok');

GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
SET ROLE authenticated;

SELECT pg_temp.sign_in('b2');
SELECT pg_temp.ok('another technician may not add or see the photo', NOT vs_check_photo_allowed(pg_temp.photo(2), true) AND NOT vs_check_photo_allowed(pg_temp.photo(2), false));
SELECT pg_temp.sign_in('b1');
DO $$ BEGIN PERFORM vs_start_my_inspection('30000000-0000-0000-0000-000000000001'); END $$;
SELECT pg_temp.ok('the inspecting technician may add and see the photo', vs_check_photo_allowed(pg_temp.photo(2), true) AND vs_check_photo_allowed(pg_temp.photo(2), false));
SELECT pg_temp.ok('odd file names are refused', NOT vs_check_photo_allowed('x', true) AND NOT vs_check_photo_allowed(NULL, true) AND NOT vs_check_photo_allowed(replace(pg_temp.photo(2), '.jpg', '.svg'), true)
  AND NOT vs_check_photo_allowed(repeat('-', 36) || '/' || repeat('-', 36) || '/' || repeat('-', 36) || '.jpg', true)
  AND NOT vs_check_photo_allowed('30000000-0000-0000-0000-000000000002/' || (pg_temp.chk(2)).id || '/90000000-0000-0000-0000-000000000001.jpg', true));
SELECT pg_temp.refused('problem without the photo', format($$SELECT vs_answer_my_check(%L, 'not_ok', 'Wet board')$$, (pg_temp.chk(2)).id));
SELECT pg_temp.refused('photo of another check', format($$SELECT vs_answer_my_check(%L, 'not_ok', 'Wet board', %L)$$, (pg_temp.chk(2)).id, pg_temp.photo(1)));
SELECT pg_temp.refused('problem without a note', format($$SELECT vs_answer_my_check(%L, 'not_ok', '', %L)$$, (pg_temp.chk(2)).id, pg_temp.photo(2)));
DO $$ BEGIN PERFORM vs_answer_my_check(p_check => (pg_temp.chk(2)).id, p_result => 'not_ok', p_notes => 'Wet board', p_photo => pg_temp.photo(2)); END $$;
SELECT pg_temp.ok('problem saved with its photo', (pg_temp.chk(2)).result = 'not_ok' AND (pg_temp.chk(2)).photo_path = pg_temp.photo(2));
DO $$ BEGIN PERFORM vs_answer_my_check((pg_temp.chk(2)).id, 'not_ok', 'Very wet board'); END $$;
SELECT pg_temp.ok('the note can change; the photo stays', (pg_temp.chk(2)).notes = 'Very wet board' AND (pg_temp.chk(2)).photo_path IS NOT NULL);
DO $$ BEGIN PERFORM vs_answer_my_check((pg_temp.chk(2)).id, 'ok', NULL); END $$;
SELECT pg_temp.ok('the photo goes when it is no longer a problem', (pg_temp.chk(2)).result = 'ok' AND (pg_temp.chk(2)).photo_path IS NULL);
DO $$ BEGIN
  PERFORM vs_answer_my_check((pg_temp.chk(2)).id, 'not_ok', 'Wet board', pg_temp.photo(2));
  PERFORM vs_answer_my_check((pg_temp.chk(1)).id, 'ok', NULL);
  PERFORM vs_answer_my_check((pg_temp.chk(3)).id, 'not_ok', 'Blown');
  PERFORM vs_finish_my_inspection('30000000-0000-0000-0000-000000000001');
END $$;
SELECT pg_temp.ok('after finishing: still visible, no new photo', vs_check_photo_allowed(pg_temp.photo(2), false) AND NOT vs_check_photo_allowed(pg_temp.photo(2), true));

SELECT pg_temp.sign_in('a1');
SELECT pg_temp.ok('the advisor sees and may add a photo', vs_check_photo_allowed(pg_temp.photo(2), true) AND vs_check_photo_allowed(pg_temp.photo(2), false));
DO $$ BEGIN PERFORM vs_raise_problem_from_check((pg_temp.chk(2)).id); END $$;
SELECT pg_temp.ok('the raised problem reads as question and answer', EXISTS (SELECT 1 FROM vs_job_card_problems WHERE source = 'inspection' AND description = 'Is there water inside? Yes: Wet board'));
RESET ROLE;
SET ROLE anon;
SELECT pg_temp.ok('not signed in: no access', NOT has_function_privilege('anon', 'public.vs_check_photo_allowed(text, boolean)', 'EXECUTE') AND NOT has_function_privilege('anon', 'public.vs_answer_my_check(uuid, text, text, text)', 'EXECUTE'));
RESET ROLE;
