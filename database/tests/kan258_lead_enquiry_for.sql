-- KAN-258 behaviour test: what a sales lead asks for (enquiry_for, enquiry_note).
-- Run on a scratch database after all migrations:
--   (echo "BEGIN; SET LOCAL vs_test.scratch = 'yes';"; cat this file; echo ROLLBACK) | psql -At -q -v ON_ERROR_STOP=1   -> every line PASS
-- SCRATCH DATABASE ONLY. Never run it on hosted Supabase.
DO $$ BEGIN IF current_setting('vs_test.scratch', true) IS DISTINCT FROM 'yes' THEN
  RAISE EXCEPTION 'Test for a scratch database only: not run, nothing was changed. Never run tests on hosted Supabase.';
END IF; END $$;
SET client_min_messages = warning;
CREATE FUNCTION pg_temp.ok(label text, cond boolean) RETURNS text LANGUAGE sql AS $$ SELECT CASE WHEN cond THEN 'PASS ' ELSE 'FAIL ' END || label $$;
CREATE FUNCTION pg_temp.error_of(stmt text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE stmt;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RETURN SQLERRM;
END $$;

INSERT INTO auth.users (id, raw_user_meta_data) VALUES ('00000000-0000-0000-0000-0000000258a1', '{"full_name": "Selvi"}');
INSERT INTO user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-0000000258a1', 'sales');
INSERT INTO sp_leads (id, owner_id, name, phone, location) VALUES ('50000000-0000-0000-0000-000000000258', '00000000-0000-0000-0000-0000000258a1', 'Ravi', '9876543210', 'Madurai');
SELECT pg_temp.ok('a lead without enquiry_for is a battery lead', (SELECT enquiry_for = ARRAY['battery'] AND enquiry_note IS NULL FROM sp_leads WHERE id = '50000000-0000-0000-0000-000000000258'));
UPDATE sp_leads SET enquiry_for = ARRAY['conversion_xl', 'vehicle_service'], enquiry_note = 'TVS XL 2019, wants a quote' WHERE id = '50000000-0000-0000-0000-000000000258';
SELECT pg_temp.ok('several kinds and a note are kept', (SELECT enquiry_for = ARRAY['conversion_xl', 'vehicle_service'] FROM sp_leads WHERE id = '50000000-0000-0000-0000-000000000258'));
SELECT pg_temp.ok('every kind is accepted',
  pg_temp.error_of($q$UPDATE sp_leads SET enquiry_for = ARRAY['battery','conversion_xl','conversion_scooter','conversion_bike','new_vehicle','vehicle_service'] WHERE id = '50000000-0000-0000-0000-000000000258'$q$) IS NULL);
SELECT pg_temp.ok('an unknown kind is refused',
  pg_temp.error_of($q$UPDATE sp_leads SET enquiry_for = ARRAY['inverter'] WHERE id = '50000000-0000-0000-0000-000000000258'$q$) LIKE '%sp_leads_enquiry_for_check%');
SELECT pg_temp.ok('an empty list is refused',
  pg_temp.error_of($q$UPDATE sp_leads SET enquiry_for = ARRAY[]::text[] WHERE id = '50000000-0000-0000-0000-000000000258'$q$) LIKE '%sp_leads_enquiry_for_check%');
SELECT pg_temp.ok('null is refused',
  pg_temp.error_of($q$UPDATE sp_leads SET enquiry_for = NULL WHERE id = '50000000-0000-0000-0000-000000000258'$q$) LIKE '%null value%');
SELECT pg_temp.ok('a note over 500 letters is refused',
  pg_temp.error_of($q$UPDATE sp_leads SET enquiry_note = repeat('x', 501) WHERE id = '50000000-0000-0000-0000-000000000258'$q$) LIKE '%sp_leads_enquiry_note_check%');
