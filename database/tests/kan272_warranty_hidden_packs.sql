-- KAN-272 behaviour test: the admin hides a pack for one warranty option; sales reads it but cannot change it.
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
  ('00000000-0000-0000-0000-0000000272a1'),  -- admin
  ('00000000-0000-0000-0000-0000000272b1'),  -- sales
  ('00000000-0000-0000-0000-0000000272c1');  -- no sales access
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000272a1', 'admin'),
  ('00000000-0000-0000-0000-0000000272b1', 'sales');
INSERT INTO sp_packs (id, chemistry, voltage_v, capacity_ah) VALUES ('27200000-0000-0000-0000-000000000001', 'LFP', 51.3, 101);
INSERT INTO sp_warranties (id, name, seq) VALUES ('27200000-0000-0000-0000-0000000000f5', 'KAN-272 five years', 30), ('27200000-0000-0000-0000-0000000000f3', 'KAN-272 three years', 20);

GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
SET ROLE authenticated;

SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000272a1', false);
SELECT pg_temp.ok('nothing is hidden to start with', NOT EXISTS (SELECT 1 FROM sp_warranty_hidden_packs));
INSERT INTO sp_warranty_hidden_packs (warranty_id, pack_id) VALUES ('27200000-0000-0000-0000-0000000000f5', '27200000-0000-0000-0000-000000000001');
SELECT pg_temp.ok('admin hides a pack for one option, recorded with who', (SELECT count(*) FROM sp_warranty_hidden_packs WHERE created_by = '00000000-0000-0000-0000-0000000272a1') = 1);
SELECT pg_temp.ok('the pack itself stays in use', (SELECT active FROM sp_packs WHERE id = '27200000-0000-0000-0000-000000000001'));
SELECT pg_temp.ok('hidden once per option', pg_temp.refused($q$INSERT INTO sp_warranty_hidden_packs (warranty_id, pack_id) VALUES ('27200000-0000-0000-0000-0000000000f5', '27200000-0000-0000-0000-000000000001')$q$));

SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000272b1', false);
SELECT pg_temp.ok('sales reads it', (SELECT count(*) FROM sp_warranty_hidden_packs) = 1);
SELECT pg_temp.ok('sales cannot hide a pack', pg_temp.refused($q$INSERT INTO sp_warranty_hidden_packs (warranty_id, pack_id) VALUES ('27200000-0000-0000-0000-0000000000f3', '27200000-0000-0000-0000-000000000001')$q$));
DELETE FROM sp_warranty_hidden_packs;
SELECT pg_temp.ok('sales cannot show it again', (SELECT count(*) FROM sp_warranty_hidden_packs) = 1);

SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000272c1', false);
SELECT pg_temp.ok('others see nothing', NOT EXISTS (SELECT 1 FROM sp_warranty_hidden_packs));

SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000272a1', false);
DELETE FROM sp_warranty_hidden_packs WHERE warranty_id = '27200000-0000-0000-0000-0000000000f5' AND pack_id = '27200000-0000-0000-0000-000000000001';
SELECT pg_temp.ok('admin shows it again', NOT EXISTS (SELECT 1 FROM sp_warranty_hidden_packs));
RESET ROLE;
