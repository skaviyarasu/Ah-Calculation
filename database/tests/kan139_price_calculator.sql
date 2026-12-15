-- KAN-139 behaviour test. Run on a scratch database after all migrations:
--   (echo "BEGIN; SET LOCAL vs_test.scratch = 'yes';"; cat this file; echo ROLLBACK) | psql -At -q -v ON_ERROR_STOP=1   -> every line PASS
-- SCRATCH DATABASE ONLY: it inserts test users, dealers and packs. Never run it on hosted Supabase.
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

-- The admin sets up packs, a dealer and prices.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000139a1', false);
INSERT INTO sp_packs (id, chemistry, voltage_v, capacity_ah) VALUES
  ('13900000-0000-0000-0000-000000000001', 'LFP', 48, 30),
  ('13900000-0000-0000-0000-000000000002', 'NMC', 60, 24);
INSERT INTO sp_dealers (id, name, city) VALUES
  ('13910000-0000-0000-0000-000000000001', 'Dealer One', 'Chennai'),
  ('13910000-0000-0000-0000-000000000002', 'Dealer Two', 'Madurai');
INSERT INTO sp_dealer_prices (dealer_id, pack_id, price) VALUES
  ('13910000-0000-0000-0000-000000000001', '13900000-0000-0000-0000-000000000001', 25000.00),
  ('13910000-0000-0000-0000-000000000002', '13900000-0000-0000-0000-000000000001', 26500.00);
SELECT pg_temp.ok('GST defaults to 18%', (SELECT gst_pct FROM sp_packs WHERE id = '13900000-0000-0000-0000-000000000001') = 18);
SELECT pg_temp.ok('price stamped with the admin', (SELECT updated_by FROM sp_dealer_prices WHERE dealer_id = '13910000-0000-0000-0000-000000000001') = '00000000-0000-0000-0000-0000000139a1');
UPDATE sp_dealer_prices SET price = 24500.00 WHERE dealer_id = '13910000-0000-0000-0000-000000000001';
UPDATE sp_dealer_prices SET price = 24500.00 WHERE dealer_id = '13910000-0000-0000-0000-000000000001';  -- same price: no history row
SELECT pg_temp.ok('history: two first prices and one change',
  (SELECT count(*) FROM sp_price_history) = 3
  AND EXISTS (SELECT 1 FROM sp_price_history WHERE dealer_id = '13910000-0000-0000-0000-000000000001' AND old_price = 25000 AND new_price = 24500 AND changed_by = '00000000-0000-0000-0000-0000000139a1'));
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
  RAISE WARNING 'PASS only LFP and NMC';
END $$;
DO $$ BEGIN
  INSERT INTO sp_dealers (name) VALUES (' dealer one ');
  RAISE WARNING 'FAIL the same dealer twice';
EXCEPTION WHEN unique_violation THEN
  RAISE WARNING 'PASS the same dealer name cannot be added twice';
END $$;
DO $$ BEGIN
  UPDATE sp_dealer_prices SET price = -1 WHERE dealer_id = '13910000-0000-0000-0000-000000000001';
  RAISE WARNING 'FAIL negative price accepted';
EXCEPTION WHEN check_violation THEN
  RAISE WARNING 'PASS no negative price';
END $$;
RESET ROLE;

-- Sales reads the same prices but cannot change them.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000139b1', false);
SELECT pg_temp.ok('sales reads packs, dealers and prices',
  (SELECT count(*) FROM sp_packs) = 2 AND (SELECT count(*) FROM sp_dealers) = 2 AND (SELECT count(*) FROM sp_dealer_prices) = 2);
SELECT pg_temp.ok('sales sees the price the admin set',
  (SELECT price FROM sp_dealer_prices WHERE dealer_id = '13910000-0000-0000-0000-000000000001') = 24500);
SELECT pg_temp.ok('sales does not read the history', (SELECT count(*) FROM sp_price_history) = 0);
UPDATE sp_dealer_prices SET price = 1 WHERE dealer_id = '13910000-0000-0000-0000-000000000001';
DELETE FROM sp_dealer_prices;
DO $$ BEGIN
  INSERT INTO sp_dealer_prices (dealer_id, pack_id, price) VALUES ('13910000-0000-0000-0000-000000000001', '13900000-0000-0000-0000-000000000002', 1);
  RAISE WARNING 'FAIL sales added a price';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE WARNING 'PASS sales cannot add a price';
END $$;
DO $$ BEGIN
  INSERT INTO sp_packs (chemistry, voltage_v, capacity_ah) VALUES ('NMC', 72, 40);
  RAISE WARNING 'FAIL sales added a pack';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE WARNING 'PASS sales cannot add a pack';
END $$;
RESET ROLE;
SELECT pg_temp.ok('sales update and delete changed nothing',
  (SELECT count(*) FROM sp_dealer_prices) = 2
  AND (SELECT price FROM sp_dealer_prices WHERE dealer_id = '13910000-0000-0000-0000-000000000001') = 24500);

-- A user without the Sales role sees nothing.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000139c1', false);
SELECT pg_temp.ok('no sales role: no prices', (SELECT count(*) FROM sp_dealer_prices) = 0 AND (SELECT count(*) FROM sp_dealers) = 0);
SELECT pg_temp.ok('sp_can is false without the role', NOT sp_can('use_price_calculator'));
RESET ROLE;

-- The admin removes a price: kept in the history; a pack with prices cannot be deleted.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000139a1', false);
DELETE FROM sp_dealer_prices WHERE dealer_id = '13910000-0000-0000-0000-000000000002';
SELECT pg_temp.ok('removed price in the history', EXISTS (SELECT 1 FROM sp_price_history WHERE dealer_id = '13910000-0000-0000-0000-000000000002' AND old_price = 26500 AND new_price IS NULL));
DO $$ BEGIN
  DELETE FROM sp_packs WHERE id = '13900000-0000-0000-0000-000000000001';
  RAISE WARNING 'FAIL pack with prices deleted';
EXCEPTION WHEN foreign_key_violation THEN
  RAISE WARNING 'PASS a priced pack cannot be deleted (mark it inactive)';
END $$;
RESET ROLE;
