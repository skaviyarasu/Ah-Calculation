-- KAN-139 / KAN-140 behaviour test (prices per Wh since KAN-140; since KAN-232 the price is per warranty option in
-- sp_warranty_rates, here the default "Standard warranty", and sp_rates keeps the GST %). Run on a scratch database after all migrations:
--   (echo "BEGIN; SET LOCAL vs_test.scratch = 'yes';"; cat this file; echo ROLLBACK) | psql -At -q -v ON_ERROR_STOP=1   -> every line PASS
-- SCRATCH DATABASE ONLY: it inserts test users, packs and rates. Never run it on hosted Supabase.
-- Refuse to run anywhere but a scratch database: the runner sets vs_test.scratch (see the line above).
DO $$ BEGIN IF current_setting('vs_test.scratch', true) IS DISTINCT FROM 'yes' THEN
  RAISE EXCEPTION 'Test for a scratch database only: not run, nothing was changed. Never run tests on hosted Supabase.';
END IF; END $$;
SET client_min_messages = warning;

CREATE FUNCTION pg_temp.ok(label text, cond boolean) RETURNS text LANGUAGE sql AS $$ SELECT CASE WHEN cond THEN 'PASS ' ELSE 'FAIL ' END || label $$;

SELECT pg_temp.ok('Sales role seeded', EXISTS (SELECT 1 FROM role_catalog WHERE role = 'sales'));
SELECT pg_temp.ok('sales may use the calculator, not manage prices',
  EXISTS (SELECT 1 FROM role_permissions WHERE role = 'sales' AND permission = 'use_price_calculator' AND resource = 'sales')
  AND NOT EXISTS (SELECT 1 FROM role_permissions WHERE role = 'sales' AND permission = 'manage_prices'));
SELECT pg_temp.ok('no rate until the admin sets one', (SELECT count(*) FROM sp_rates) = 0 AND (SELECT count(*) FROM sp_warranty_rates) = 0);

-- Test data (as postgres, RLS bypassed)
INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-0000000139a1'),  -- admin
  ('00000000-0000-0000-0000-0000000139b1'),  -- sales
  ('00000000-0000-0000-0000-0000000139c1');  -- service advisor (no sales access)
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000139a1', 'admin'),
  ('00000000-0000-0000-0000-0000000139b1', 'sales'),
  ('00000000-0000-0000-0000-0000000139c1', 'service_advisor');

-- Supabase's default grants (the scratch database lacks them)
GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;

-- The admin lists packs per chemistry and sets the price per kWh.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000139a1', false);
INSERT INTO sp_packs (id, chemistry, voltage_v, capacity_ah) VALUES
  ('13900000-0000-0000-0000-000000000001', 'LFP', 48, 30),
  ('13900000-0000-0000-0000-000000000002', 'NMC', 60, 24),
  ('13900000-0000-0000-0000-000000000003', 'NMC', 48, 30);
INSERT INTO sp_rates (chemistry) VALUES ('LFP'), ('NMC');
INSERT INTO sp_warranty_rates (warranty_id, chemistry, rate_per_wh) VALUES ((SELECT id FROM sp_warranties WHERE is_default), 'LFP', 16.00), ((SELECT id FROM sp_warranties WHERE is_default), 'NMC', 18.50);
SELECT pg_temp.ok('GST defaults to 18%', (SELECT gst_pct FROM sp_rates WHERE chemistry = 'LFP') = 18);
SELECT pg_temp.ok('rate stamped with the admin', (SELECT updated_by FROM sp_warranty_rates WHERE chemistry = 'LFP') = '00000000-0000-0000-0000-0000000139a1');
UPDATE sp_warranty_rates SET rate_per_wh = 15.50 WHERE chemistry = 'LFP';
UPDATE sp_warranty_rates SET rate_per_wh = 15.50 WHERE chemistry = 'LFP';  -- same rate: no history row
SELECT pg_temp.ok('history: two first GST rows, two first rates and one change',
  (SELECT count(*) FROM sp_rate_history) = 5
  AND EXISTS (SELECT 1 FROM sp_rate_history WHERE chemistry = 'LFP' AND old_rate = 16 AND new_rate = 15.5 AND warranty_id = (SELECT id FROM sp_warranties WHERE is_default) AND changed_by = '00000000-0000-0000-0000-0000000139a1'));
UPDATE sp_rates SET gst_pct = 5 WHERE chemistry = 'NMC';
SELECT pg_temp.ok('GST change kept in the history', EXISTS (SELECT 1 FROM sp_rate_history WHERE chemistry = 'NMC' AND old_gst_pct = 18 AND new_gst_pct = 5 AND old_rate IS NULL AND warranty_id IS NULL));
UPDATE sp_rates SET gst_pct = 18 WHERE chemistry = 'NMC';
SELECT pg_temp.ok('the same size may be listed for LFP and for NMC', (SELECT count(*) FROM sp_packs WHERE voltage_v = 48 AND capacity_ah = 30) = 2);
INSERT INTO sp_packs (chemistry, voltage_v, capacity_ah) VALUES ('LFP', 60, 24);
SELECT pg_temp.ok('LFP and NMC keep their own pack lists',
  (SELECT count(*) FROM sp_packs WHERE chemistry = 'LFP') = 2 AND (SELECT count(*) FROM sp_packs WHERE chemistry = 'NMC') = 2);
DO $$ BEGIN
  INSERT INTO sp_packs (chemistry, voltage_v, capacity_ah) VALUES ('LFP', 48, 30);
  RAISE WARNING 'FAIL the same pack twice';
EXCEPTION WHEN unique_violation THEN
  RAISE WARNING 'PASS the same pack cannot be listed twice';
END $$;
DO $$ BEGIN
  INSERT INTO sp_packs (chemistry, voltage_v, capacity_ah) VALUES ('LCO', 48, 30);
  RAISE WARNING 'FAIL another chemistry accepted';
EXCEPTION WHEN check_violation THEN
  RAISE WARNING 'PASS only LFP and NMC packs';
END $$;
DO $$ BEGIN
  INSERT INTO sp_warranty_rates (warranty_id, chemistry, rate_per_wh) VALUES ((SELECT id FROM sp_warranties WHERE is_default), 'LCO', 1);
  RAISE WARNING 'FAIL a rate for another chemistry';
EXCEPTION WHEN check_violation THEN
  RAISE WARNING 'PASS only LFP and NMC rates';
END $$;
DO $$ BEGIN
  INSERT INTO sp_warranty_rates (warranty_id, chemistry, rate_per_wh) VALUES ((SELECT id FROM sp_warranties WHERE is_default), 'LFP', 1);
  RAISE WARNING 'FAIL two LFP rates';
EXCEPTION WHEN unique_violation THEN
  RAISE WARNING 'PASS one rate per chemistry and warranty';
END $$;
DO $$ BEGIN
  UPDATE sp_warranty_rates SET rate_per_wh = -1 WHERE chemistry = 'LFP';
  RAISE WARNING 'FAIL negative rate accepted';
EXCEPTION WHEN check_violation THEN
  RAISE WARNING 'PASS no negative rate';
END $$;
DO $$ BEGIN
  UPDATE sp_packs SET voltage_v = 0 WHERE id = '13900000-0000-0000-0000-000000000001';
  RAISE WARNING 'FAIL zero voltage accepted';
EXCEPTION WHEN check_violation THEN
  RAISE WARNING 'PASS voltage and Ah above zero';
END $$;
RESET ROLE;

-- Sales reads the same rates and packs but cannot change them.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000139b1', false);
SELECT pg_temp.ok('sales reads packs and rates', (SELECT count(*) FROM sp_packs) = 4 AND (SELECT count(*) FROM sp_rates) = 2 AND (SELECT count(*) FROM sp_warranty_rates) = 2);
SELECT pg_temp.ok('sales sees the rate the admin set', (SELECT rate_per_wh FROM sp_warranty_rates WHERE chemistry = 'LFP') = 15.5);
SELECT pg_temp.ok('sales does not read the history', (SELECT count(*) FROM sp_rate_history) = 0);
UPDATE sp_warranty_rates SET rate_per_wh = 1;
DELETE FROM sp_warranty_rates;
UPDATE sp_rates SET gst_pct = 1;
DELETE FROM sp_rates;
UPDATE sp_packs SET active = false;
DO $$ BEGIN
  INSERT INTO sp_packs (chemistry, voltage_v, capacity_ah) VALUES ('NMC', 72, 40);
  RAISE WARNING 'FAIL sales added a pack';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE WARNING 'PASS sales cannot add a pack';
END $$;
RESET ROLE;
SELECT pg_temp.ok('sales update and delete changed nothing',
  (SELECT count(*) FROM sp_rates) = 2
  AND (SELECT rate_per_wh FROM sp_warranty_rates WHERE chemistry = 'LFP') = 15.5
  AND (SELECT gst_pct FROM sp_rates WHERE chemistry = 'LFP') = 18
  AND (SELECT count(*) FROM sp_packs WHERE active) = 4);

-- A user without the Sales role sees nothing.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000139c1', false);
SELECT pg_temp.ok('no sales role: no rates or packs', (SELECT count(*) FROM sp_rates) = 0 AND (SELECT count(*) FROM sp_warranty_rates) = 0 AND (SELECT count(*) FROM sp_packs) = 0);
SELECT pg_temp.ok('sp_can is false without the role', NOT sp_can('use_price_calculator'));
RESET ROLE;

-- KAN-140: the admin may set a price per Wh with up to 4 decimals.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000139a1', false);
UPDATE sp_warranty_rates SET rate_per_wh = 12.3456 WHERE chemistry = 'NMC';
SELECT pg_temp.ok('price per Wh keeps 4 decimals', (SELECT rate_per_wh FROM sp_warranty_rates WHERE chemistry = 'NMC') = 12.3456
  AND EXISTS (SELECT 1 FROM sp_rate_history WHERE chemistry = 'NMC' AND old_rate = 18.5 AND new_rate = 12.3456));
RESET ROLE;
