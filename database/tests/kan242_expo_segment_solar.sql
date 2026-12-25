-- KAN-242: run on a scratch database only, inside BEGIN; SET LOCAL vs_test.scratch = 'yes'; ... ROLLBACK.
DO $$ BEGIN IF current_setting('vs_test.scratch', true) IS DISTINCT FROM 'yes' THEN RAISE EXCEPTION 'scratch database only'; END IF; END $$;
CREATE FUNCTION pg_temp.error_of(q text) RETURNS text LANGUAGE plpgsql AS $f$ BEGIN EXECUTE q; RETURN NULL; EXCEPTION WHEN OTHERS THEN RETURN SQLERRM; END $f$;
INSERT INTO auth.users (id) VALUES ('00000000-0000-0000-0000-0000000242a1');
SELECT CASE WHEN pg_temp.error_of($q$INSERT INTO mk_expo_leads (owner_id, event_name, name, mobile, segment) VALUES ('00000000-0000-0000-0000-0000000242a1', 'Solar expo', 'Ravi', '9876522222', 'solar')$q$) IS NULL THEN 'PASS' ELSE 'FAIL' END || ' solar allowed';
SELECT CASE WHEN pg_temp.error_of($q$INSERT INTO mk_expo_leads (owner_id, event_name, name, mobile, segment) VALUES ('00000000-0000-0000-0000-0000000242a1', 'Solar expo', 'Mani', '9876533333', 'wind')$q$) LIKE '%segment_check%' THEN 'PASS' ELSE 'FAIL' END || ' unknown segment refused';
SELECT CASE WHEN pg_temp.error_of($q$INSERT INTO mk_expo_leads (owner_id, event_name, name, mobile, segment) VALUES ('00000000-0000-0000-0000-0000000242a1', 'Solar expo', 'Kumar', '9876544444', 'electrician')$q$) IS NULL THEN 'PASS' ELSE 'FAIL' END || ' older segments still allowed';
