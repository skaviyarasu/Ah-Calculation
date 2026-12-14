-- KAN-136 behaviour test: one running stage per technician, also when two starts arrive at once.
-- Part 1 (this file) runs in a transaction that is rolled back:
--   (echo "BEGIN; SET LOCAL vs_test.scratch = 'yes';"; cat this file; echo ROLLBACK) | psql -At -q -v ON_ERROR_STOP=1   -> every line PASS
-- Part 2 (the race) is in tests/kan136_race.sh: two real sessions start a stage at the same moment.
-- SCRATCH DATABASE ONLY: it inserts test data. Never run it on hosted Supabase.
-- Refuse to run anywhere but a scratch database: the runner sets vs_test.scratch (see the line above).
DO $$ BEGIN IF current_setting('vs_test.scratch', true) IS DISTINCT FROM 'yes' THEN
  RAISE EXCEPTION 'Test for a scratch database only: not run, nothing was changed. Never run tests on hosted Supabase.';
END IF; END $$;
SET client_min_messages = warning;

INSERT INTO auth.users (id) VALUES ('00000000-0000-0000-0000-0000000136a1');
INSERT INTO vs_service_types (id, code, name) VALUES ('10000000-0000-0000-0000-000000000136', 'RST', 'Race test');
INSERT INTO vs_vehicles (id, reg_no) VALUES ('60000000-0000-0000-0000-000000000136', 'TN01RS0136');
INSERT INTO vs_technicians (id, name) VALUES
  ('20000000-0000-0000-0000-000000000136', 'Tech Race'),
  ('20000000-0000-0000-0000-000000000137', 'Tech Other');
INSERT INTO vs_technician_service_types (technician_id, service_type_id) VALUES
  ('20000000-0000-0000-0000-000000000136', '10000000-0000-0000-0000-000000000136'),
  ('20000000-0000-0000-0000-000000000137', '10000000-0000-0000-0000-000000000136');
INSERT INTO vs_job_cards (id, customer_name, customer_phone, service_type_id, vehicle_id, created_by) VALUES
  ('30000000-0000-0000-0000-000000000136', 'Race A', '9000000136', '10000000-0000-0000-0000-000000000136', '60000000-0000-0000-0000-000000000136', '00000000-0000-0000-0000-0000000136a1'),
  ('30000000-0000-0000-0000-000000000137', 'Race B', '9000000137', '10000000-0000-0000-0000-000000000136', '60000000-0000-0000-0000-000000000136', '00000000-0000-0000-0000-0000000136a1');
INSERT INTO vs_stages (id, service_type_id, name) VALUES ('70000000-0000-0000-0000-000000000136', '10000000-0000-0000-0000-000000000136', 'Repair');

CREATE FUNCTION pg_temp.ok(label text, cond boolean) RETURNS text LANGUAGE sql AS $$ SELECT CASE WHEN cond THEN 'PASS ' ELSE 'FAIL ' END || label $$;
CREATE FUNCTION pg_temp.start(card uuid, tech uuid) RETURNS uuid LANGUAGE sql AS $$
  INSERT INTO vs_job_card_stage_logs (job_card_id, stage_id, technician_id, entered_by)
  VALUES (card, '70000000-0000-0000-0000-000000000136', tech, '00000000-0000-0000-0000-0000000136a1') RETURNING id $$;

SELECT pg_temp.ok('index exists', EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'vs_job_card_stage_logs_one_running_idx'));
SELECT pg_temp.ok('first stage starts', pg_temp.start('30000000-0000-0000-0000-000000000136', '20000000-0000-0000-0000-000000000136') IS NOT NULL);
DO $$ BEGIN
  PERFORM pg_temp.start('30000000-0000-0000-0000-000000000137', '20000000-0000-0000-0000-000000000136');
  RAISE WARNING 'FAIL second running stage was allowed';
EXCEPTION WHEN raise_exception THEN
  RAISE WARNING 'PASS second running stage refused with the usual message (%)', SQLERRM;
END $$;
SELECT pg_temp.ok('another technician is not blocked', pg_temp.start('30000000-0000-0000-0000-000000000137', '20000000-0000-0000-0000-000000000137') IS NOT NULL);
UPDATE vs_job_card_stage_logs SET ended_at = started_at + interval '1 minute'
 WHERE technician_id = '20000000-0000-0000-0000-000000000136' AND ended_at IS NULL;
SELECT pg_temp.ok('after stopping, a new stage starts', pg_temp.start('30000000-0000-0000-0000-000000000137', '20000000-0000-0000-0000-000000000136') IS NOT NULL);
DO $$ BEGIN
  UPDATE vs_job_card_stage_logs SET ended_at = NULL
   WHERE technician_id = '20000000-0000-0000-0000-000000000136' AND ended_at IS NOT NULL;
  RAISE WARNING 'FAIL reopening a stopped stage while another runs was allowed';
EXCEPTION WHEN raise_exception THEN
  RAISE WARNING 'PASS reopening a stopped stage while another runs refused';
END $$;
-- The index holds even when the trigger is not run (any other path to the table).
SET session_replication_role = replica;
DO $$ BEGIN
  PERFORM pg_temp.start('30000000-0000-0000-0000-000000000136', '20000000-0000-0000-0000-000000000136');
  RAISE WARNING 'FAIL index let a second running stage in';
EXCEPTION WHEN unique_violation THEN
  RAISE WARNING 'PASS index refuses a second running stage without the trigger';
END $$;
SET session_replication_role = origin;
SELECT pg_temp.ok('stopped stages of one technician are not limited',
  (SELECT count(*) FROM vs_job_card_stage_logs WHERE technician_id = '20000000-0000-0000-0000-000000000136') = 2);
