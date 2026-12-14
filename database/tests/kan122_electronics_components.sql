-- KAN-122 behaviour test. Run on a scratch database after all migrations:
--   (echo "BEGIN; SET LOCAL vs_test.scratch = 'yes';"; cat this file; echo ROLLBACK) | psql -At -q -v ON_ERROR_STOP=1   -> every line PASS
-- SCRATCH DATABASE ONLY: it inserts test users, units and job cards. Never run it on hosted Supabase.
-- Refuse to run anywhere but a scratch database: the runner sets vs_test.scratch (see the line above).
DO $$ BEGIN IF current_setting('vs_test.scratch', true) IS DISTINCT FROM 'yes' THEN
  RAISE EXCEPTION 'Test for a scratch database only: not run, nothing was changed. Never run tests on hosted Supabase.';
END IF; END $$;
SET client_min_messages = warning;

CREATE FUNCTION pg_temp.ok(label text, cond boolean) RETURNS text LANGUAGE sql AS $$ SELECT CASE WHEN cond THEN 'PASS ' ELSE 'FAIL ' END || label $$;

INSERT INTO auth.users (id) VALUES ('00000000-0000-0000-0000-0000000000a1');
-- Electronics service (code ES, seeded) with lists for chargers, motors and every kind.
INSERT INTO vs_problem_types (id, service_type_id, name, unit_kind, labour_charge)
SELECT v.id::uuid, t.id, v.name, v.kind, v.charge
  FROM vs_service_types t,
       (VALUES ('81000000-0000-0000-0000-000000000001', 'Charger - no output', 'charger', 450.00),
               ('81000000-0000-0000-0000-000000000002', 'Motor - noise', 'motor', NULL),
               ('81000000-0000-0000-0000-000000000003', 'Loose connector', NULL, NULL)) AS v(id, name, kind, charge)
 WHERE t.code = 'ES';
INSERT INTO vs_checklist_items (service_type_id, label, unit_kind, sort_order)
SELECT t.id, v.label, v.kind, v.ord
  FROM vs_service_types t,
       (VALUES ('Charger: output voltage', 'charger', 10), ('Motor: winding resistance', 'motor', 20), ('Housing cracks', NULL, 30)) AS v(label, kind, ord)
 WHERE t.code = 'ES';
INSERT INTO vs_units (id, tag_no, kind) VALUES ('82000000-0000-0000-0000-000000000001', 'U-TEST-1', 'charger');
INSERT INTO vs_job_cards (id, customer_name, service_type_id, unit_id, created_by)
SELECT '83000000-0000-0000-0000-000000000001', 'Test', t.id, '82000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1'
  FROM vs_service_types t WHERE t.code = 'ES';

SELECT pg_temp.ok('charger card gets the charger check', EXISTS (SELECT 1 FROM vs_job_card_checks WHERE job_card_id = '83000000-0000-0000-0000-000000000001' AND label = 'Charger: output voltage'));
SELECT pg_temp.ok('charger card gets the every-kind check', EXISTS (SELECT 1 FROM vs_job_card_checks WHERE job_card_id = '83000000-0000-0000-0000-000000000001' AND label = 'Housing cracks'));
SELECT pg_temp.ok('charger card does not get the motor check', NOT EXISTS (SELECT 1 FROM vs_job_card_checks WHERE job_card_id = '83000000-0000-0000-0000-000000000001' AND label = 'Motor: winding resistance'));

INSERT INTO vs_job_card_problems (job_card_id, description, problem_type_id) VALUES
  ('83000000-0000-0000-0000-000000000001', 'No output', '81000000-0000-0000-0000-000000000001'),
  ('83000000-0000-0000-0000-000000000001', 'Loose plug', '81000000-0000-0000-0000-000000000003');
SELECT pg_temp.ok('charger and every-kind problem types accepted', (SELECT count(*) FROM vs_job_card_problems WHERE job_card_id = '83000000-0000-0000-0000-000000000001') = 2);
DO $$ BEGIN
  INSERT INTO vs_job_card_problems (job_card_id, description, problem_type_id)
  VALUES ('83000000-0000-0000-0000-000000000001', 'Noise', '81000000-0000-0000-0000-000000000002');
  RAISE WARNING 'FAIL motor problem type accepted on a charger card';
EXCEPTION WHEN raise_exception THEN
  RAISE WARNING 'PASS motor problem type refused on a charger card (%)', SQLERRM;
END $$;
DO $$ BEGIN
  INSERT INTO vs_checklist_items (problem_type_id, label, unit_kind) VALUES ('81000000-0000-0000-0000-000000000001', 'x', 'charger');
  RAISE WARNING 'FAIL component set on a problem-type check';
EXCEPTION WHEN check_violation THEN
  RAISE WARNING 'PASS component only on general checks';
END $$;
SELECT pg_temp.ok('labour charge stored', (SELECT labour_charge FROM vs_problem_types WHERE id = '81000000-0000-0000-0000-000000000001') = 450.00);
