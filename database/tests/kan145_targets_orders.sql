-- KAN-145 behaviour test: monthly targets (admin), orders on leads (kWh and price-list value worked out in
-- the database, repeat flag, lead to Customer), admin validation of the order value.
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
  ('00000000-0000-0000-0000-0000000145a1'),  -- admin
  ('00000000-0000-0000-0000-0000000145b1'),  -- sales: Anu
  ('00000000-0000-0000-0000-0000000145b2'),  -- sales: Bala
  ('00000000-0000-0000-0000-0000000145c1');  -- no sales access
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000145a1', 'admin'),
  ('00000000-0000-0000-0000-0000000145b1', 'sales'),
  ('00000000-0000-0000-0000-0000000145b2', 'sales');
INSERT INTO sp_packs (id, chemistry, voltage_v, capacity_ah) VALUES
  ('14500000-0000-0000-0000-000000000001', 'LFP', 51.2, 100),
  ('14500000-0000-0000-0000-000000000002', 'LFP', 48, 30),
  ('14500000-0000-0000-0000-000000000003', 'NMC', 48, 26);
DELETE FROM sp_warranty_rates;
DELETE FROM sp_rates;
INSERT INTO sp_rates (chemistry, gst_pct) VALUES ('LFP', 18);
-- KAN-232: the price per Wh is per warranty option; the default one prices orders placed without a warranty
INSERT INTO sp_warranty_rates (warranty_id, chemistry, rate_per_wh) VALUES ((SELECT id FROM sp_warranties WHERE is_default), 'LFP', 11.9);

GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
SET ROLE authenticated;

-- Admin sets targets
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000145a1', false);
INSERT INTO sp_targets (owner_id, month, kwh_target, revenue_target) VALUES ('00000000-0000-0000-0000-0000000145b1', '2027-01-01', 100, 1200000);
INSERT INTO sp_targets (owner_id, month, kwh_target, revenue_target, lfp_kwh, nmc_kwh) VALUES ('00000000-0000-0000-0000-0000000145b2', '2027-01-01', 50, 600000, 30, 20);
SELECT pg_temp.ok('admin sets targets; who stamped', (SELECT count(*) FROM sp_targets WHERE updated_by = '00000000-0000-0000-0000-0000000145a1') = 2);
UPDATE sp_targets SET kwh_target = 120 WHERE owner_id = '00000000-0000-0000-0000-0000000145b1';
SELECT pg_temp.ok('target changes kept (added, then 100 to 120)', (SELECT count(*) FROM sp_target_history WHERE owner_id = '00000000-0000-0000-0000-0000000145b1') = 2
  AND EXISTS (SELECT 1 FROM sp_target_history WHERE old_kwh = 100 AND new_kwh = 120));
SELECT pg_temp.ok('split must add up to the kWh target', pg_temp.refused($q$INSERT INTO sp_targets (owner_id, month, kwh_target, revenue_target, lfp_kwh, nmc_kwh) VALUES ('00000000-0000-0000-0000-0000000145b1', '2027-02-01', 50, 1, 30, 10)$q$));
SELECT pg_temp.ok('split both or none', pg_temp.refused($q$INSERT INTO sp_targets (owner_id, month, kwh_target, revenue_target, lfp_kwh) VALUES ('00000000-0000-0000-0000-0000000145b1', '2027-02-01', 50, 1, 50)$q$));
SELECT pg_temp.ok('month must be the first of a month', pg_temp.refused($q$INSERT INTO sp_targets (owner_id, month, kwh_target, revenue_target) VALUES ('00000000-0000-0000-0000-0000000145b1', '2027-02-10', 50, 1)$q$));
SELECT pg_temp.ok('no target for someone without sales access', pg_temp.refused($q$INSERT INTO sp_targets (owner_id, month, kwh_target, revenue_target) VALUES ('00000000-0000-0000-0000-0000000145c1', '2027-01-01', 5, 1)$q$));

-- Anu
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000145b1', false);
SELECT pg_temp.ok('salesperson sees only own target and its history', (SELECT count(*) FROM sp_targets) = 1 AND (SELECT count(*) FROM sp_target_history) = 2);
UPDATE sp_targets SET kwh_target = 1;
SELECT pg_temp.ok('salesperson cannot change a target', (SELECT kwh_target FROM sp_targets) = 120);
SELECT pg_temp.ok('salesperson cannot add a target', pg_temp.refused($q$INSERT INTO sp_targets (owner_id, month, kwh_target, revenue_target) VALUES ('00000000-0000-0000-0000-0000000145b1', '2027-03-01', 999, 1)$q$));

INSERT INTO sp_leads (id, name, phone, location) VALUES ('14500000-0000-0000-0000-0000000000a1', 'Ravi', '9000000145', 'Madurai');
SELECT sp_place_order('14500000-0000-0000-0000-0000000000a1', current_date - 20, 120000, 'first order',
  '[{"pack_id":"14500000-0000-0000-0000-000000000001","quantity":2},{"pack_id":"14500000-0000-0000-0000-000000000002","quantity":1}]'::jsonb) IS NOT NULL AS placed \gset
SELECT pg_temp.ok('order placed: kWh 51.2x100x2 + 48x30 = 11.68 kWh', (SELECT kwh FROM sp_orders WHERE note = 'first order') = 11.68);
SELECT pg_temp.ok('price-list value from the price per Wh: 2 x 60928 + 17136 = 138992', (SELECT list_value FROM sp_orders WHERE note = 'first order') = 138992);
SELECT pg_temp.ok('order value kept as agreed (off the price list, not blocked)', (SELECT value_excl_gst FROM sp_orders WHERE note = 'first order') = 120000);
SELECT pg_temp.ok('credited to the lead''s salesperson, pending, not repeat', (SELECT owner_id = '00000000-0000-0000-0000-0000000145b1' AND validation = 'pending' AND NOT is_repeat FROM sp_orders WHERE note = 'first order'));
SELECT pg_temp.ok('lines keep V, Ah and the list price of one pack', (SELECT count(*) FROM sp_order_lines WHERE voltage_v = 51.2 AND capacity_ah = 100 AND quantity = 2 AND list_unit_price = 60928) = 1);
SELECT pg_temp.ok('lead moved to Customer, logged', (SELECT stage FROM sp_leads WHERE id = '14500000-0000-0000-0000-0000000000a1') = 'customer'
  AND EXISTS (SELECT 1 FROM sp_lead_stage_log WHERE lead_id = '14500000-0000-0000-0000-0000000000a1' AND to_stage = 'customer'));
SELECT sp_place_order('14500000-0000-0000-0000-0000000000a1', current_date - 5, 30000, 'repeat',
  '[{"pack_id":"14500000-0000-0000-0000-000000000003","quantity":2}]'::jsonb) IS NOT NULL AS placed2 \gset
SELECT pg_temp.ok('second order on the lead is a repeat; no NMC price -> no list value', (SELECT is_repeat AND list_value IS NULL AND kwh = 2.496 FROM sp_orders WHERE note = 'repeat'));
SELECT pg_temp.ok('no battery refused', pg_temp.refused($q$SELECT sp_place_order('14500000-0000-0000-0000-0000000000a1', current_date - 20, 1, null, '[]'::jsonb)$q$));
SELECT pg_temp.ok('same pack twice refused', pg_temp.refused($q$SELECT sp_place_order('14500000-0000-0000-0000-0000000000a1', current_date - 20, 1, null, '[{"pack_id":"14500000-0000-0000-0000-000000000002","quantity":1},{"pack_id":"14500000-0000-0000-0000-000000000002","quantity":1}]'::jsonb)$q$));
SELECT pg_temp.ok('zero value refused', pg_temp.refused($q$SELECT sp_place_order('14500000-0000-0000-0000-0000000000a1', current_date - 20, 0, null, '[{"pack_id":"14500000-0000-0000-0000-000000000002","quantity":1}]'::jsonb)$q$));
SELECT pg_temp.ok('future order date refused', pg_temp.refused($q$SELECT sp_place_order('14500000-0000-0000-0000-0000000000a1', current_date + 30, 1, null, '[{"pack_id":"14500000-0000-0000-0000-000000000002","quantity":1}]'::jsonb)$q$));
SELECT pg_temp.ok('a refused order leaves nothing behind', (SELECT count(*) FROM sp_orders) = 2);
SELECT pg_temp.ok('orders cannot be written directly', pg_temp.refused($q$INSERT INTO sp_orders (lead_id, owner_id, order_date, value_excl_gst, kwh) VALUES ('14500000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000145b1', current_date - 20, 1, 1)$q$)
  AND pg_temp.refused($q$INSERT INTO sp_order_lines (order_id, pack_id, chemistry, voltage_v, capacity_ah, quantity) SELECT id, '14500000-0000-0000-0000-000000000002', 'LFP', 48, 30, 1 FROM sp_orders LIMIT 1$q$));
SELECT pg_temp.ok('kWh of an order cannot be changed', pg_temp.refused($q$UPDATE sp_orders SET kwh = 999 WHERE note = 'first order'$q$));
SELECT pg_temp.ok('salesperson cannot validate', pg_temp.refused($q$UPDATE sp_orders SET validation = 'validated' WHERE note = 'first order'$q$));
UPDATE sp_orders SET delivered_on = current_date - 15 WHERE note = 'first order';
SELECT pg_temp.ok('salesperson marks delivered', (SELECT delivered_on FROM sp_orders WHERE note = 'first order') = current_date - 15);
SELECT pg_temp.ok('paid before the order date refused', pg_temp.refused($q$UPDATE sp_orders SET paid_on = current_date - 30 WHERE note = 'first order'$q$));
SELECT pg_temp.ok('a lead with orders cannot be deleted', pg_temp.refused($q$DELETE FROM sp_leads WHERE id = '14500000-0000-0000-0000-0000000000a1'$q$));

-- Bala sees none of it and cannot order on Anu's lead
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000145b2', false);
SELECT pg_temp.ok('Bala sees no orders of Anu', (SELECT count(*) FROM sp_orders) = 0 AND (SELECT count(*) FROM sp_order_lines) = 0);
SELECT pg_temp.ok('Bala cannot order on Anu''s lead', pg_temp.refused($q$SELECT sp_place_order('14500000-0000-0000-0000-0000000000a1', current_date - 20, 1, null, '[{"pack_id":"14500000-0000-0000-0000-000000000002","quantity":1}]'::jsonb)$q$));

-- No sales access
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000145c1', false);
SELECT pg_temp.ok('no sales access: no orders, no targets', (SELECT count(*) FROM sp_orders) = 0 AND (SELECT count(*) FROM sp_targets) = 0);

-- Admin validates
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000145a1', false);
SELECT pg_temp.ok('needs discussion requires a note', pg_temp.refused($q$UPDATE sp_orders SET validation = 'discuss' WHERE note = 'first order'$q$));
UPDATE sp_orders SET validation = 'discuss', validation_note = '14 % below the price list' WHERE note = 'first order';
UPDATE sp_orders SET validation = 'validated' WHERE note = 'repeat';
SELECT pg_temp.ok('admin validates; who and when stamped', (SELECT count(*) FROM sp_orders WHERE validated_by = '00000000-0000-0000-0000-0000000145a1' AND validated_at IS NOT NULL) = 2);

-- Anu changes a value: back to pending; cannot delete a validated order
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000145b1', false);
UPDATE sp_orders SET value_excl_gst = 130000 WHERE note = 'first order';
SELECT pg_temp.ok('changed value goes back to pending', (SELECT validation = 'pending' AND validation_note IS NULL AND validated_by IS NULL FROM sp_orders WHERE note = 'first order'));
DELETE FROM sp_orders WHERE note = 'repeat';
SELECT pg_temp.ok('a validated order cannot be deleted by the salesperson', (SELECT count(*) FROM sp_orders WHERE note = 'repeat') = 1);

-- Lead given to Bala: Anu keeps the credit and still sees her order
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000145a1', false);
UPDATE sp_leads SET owner_id = '00000000-0000-0000-0000-0000000145b2' WHERE id = '14500000-0000-0000-0000-0000000000a1';
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000145b1', false);
SELECT pg_temp.ok('after the lead moves, Anu still sees her orders', (SELECT count(*) FROM sp_orders WHERE owner_id = '00000000-0000-0000-0000-0000000145b1') = 2);
DELETE FROM sp_orders WHERE note = 'first order';
SELECT pg_temp.ok('salesperson deletes a pending order (lines go with it)', (SELECT count(*) FROM sp_orders WHERE note = 'first order') = 0);
RESET ROLE;
SELECT pg_temp.ok('lines of the deleted order are gone', (SELECT count(*) FROM sp_order_lines WHERE voltage_v = 51.2 AND capacity_ah = 100) = 0);
SELECT pg_temp.ok('RLS on for the new tables', (SELECT bool_and(relrowsecurity) FROM pg_class WHERE relname IN ('sp_targets', 'sp_target_history', 'sp_orders', 'sp_order_lines')));
