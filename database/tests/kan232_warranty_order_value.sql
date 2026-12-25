-- KAN-232 / KAN-233 behaviour test: warranty options and their price per Wh (admin), price lists with the
-- warranty and the quoted value, orders placed from a price list at the warranty's price (one per list, not
-- expired), the default warranty for orders placed without one.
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

SELECT pg_temp.ok('Standard warranty seeded as the one default', (SELECT count(*) FROM sp_warranties WHERE is_default AND active AND name = 'Standard warranty') = 1);
SELECT pg_temp.ok('sp_rates has no price per Wh any more', NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'sp_rates' AND column_name = 'rate_per_wh'));

INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-0000000232a1'),  -- admin
  ('00000000-0000-0000-0000-0000000232b1'),  -- sales: Anu
  ('00000000-0000-0000-0000-0000000232c1');  -- no sales access
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000232a1', 'admin'),
  ('00000000-0000-0000-0000-0000000232b1', 'sales');
INSERT INTO sp_packs (id, chemistry, voltage_v, capacity_ah) VALUES
  ('23200000-0000-0000-0000-000000000001', 'LFP', 51.2, 100),
  ('23200000-0000-0000-0000-000000000002', 'NMC', 48, 26);
DELETE FROM sp_warranty_rates;
DELETE FROM sp_rates;

GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
SET ROLE authenticated;

-- Admin: GST per chemistry, warranty options and their prices
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000232a1', false);
INSERT INTO sp_rates (chemistry, gst_pct) VALUES ('LFP', 18), ('NMC', 18);
INSERT INTO sp_warranties (id, name, months, terms, seq) VALUES ('23200000-0000-0000-0000-0000000000f3', '3 years', 36, 'Free replacement of a failed cell within 3 years.', 20);
INSERT INTO sp_warranties (id, name, months, seq) VALUES ('23200000-0000-0000-0000-0000000000f5', '5 years', 60, 30);
INSERT INTO sp_warranty_rates (warranty_id, chemistry, rate_per_wh) VALUES
  ((SELECT id FROM sp_warranties WHERE is_default), 'LFP', 11.9),
  ('23200000-0000-0000-0000-0000000000f3', 'LFP', 12.5),
  ('23200000-0000-0000-0000-0000000000f3', 'NMC', 13.5);
SELECT pg_temp.ok('admin adds warranty options; created_by stamped', (SELECT created_by FROM sp_warranties WHERE name = '3 years') = '00000000-0000-0000-0000-0000000232a1');
SELECT pg_temp.ok('rates stamped with the admin', (SELECT count(*) FROM sp_warranty_rates WHERE updated_by = '00000000-0000-0000-0000-0000000232a1') = 3);
UPDATE sp_warranty_rates SET rate_per_wh = 12.6 WHERE warranty_id = '23200000-0000-0000-0000-0000000000f3' AND chemistry = 'LFP';
SELECT pg_temp.ok('price change kept with its warranty',
  EXISTS (SELECT 1 FROM sp_rate_history WHERE warranty_id = '23200000-0000-0000-0000-0000000000f3' AND chemistry = 'LFP' AND old_rate = 12.5 AND new_rate = 12.6));
UPDATE sp_rates SET gst_pct = 5 WHERE chemistry = 'NMC';
SELECT pg_temp.ok('GST change kept without a warranty', EXISTS (SELECT 1 FROM sp_rate_history WHERE chemistry = 'NMC' AND warranty_id IS NULL AND old_gst_pct = 18 AND new_gst_pct = 5 AND old_rate IS NULL));
UPDATE sp_rates SET gst_pct = 18 WHERE chemistry = 'NMC';
SELECT pg_temp.ok('same warranty name twice refused', pg_temp.refused($q$INSERT INTO sp_warranties (name) VALUES ('3 years')$q$));
SELECT pg_temp.ok('months 1 to 240 only', pg_temp.refused($q$INSERT INTO sp_warranties (name, months) VALUES ('forever', 500)$q$));
SELECT pg_temp.ok('a second default refused', pg_temp.refused($q$UPDATE sp_warranties SET is_default = true WHERE name = '5 years'$q$));
SELECT pg_temp.ok('the default cannot be retired', pg_temp.refused($q$UPDATE sp_warranties SET active = false WHERE is_default$q$));
DELETE FROM sp_warranties WHERE name = '5 years';
SELECT pg_temp.ok('a warranty option is never deleted (retired instead)', EXISTS (SELECT 1 FROM sp_warranties WHERE name = '5 years'));
SELECT sp_set_default_warranty('23200000-0000-0000-0000-0000000000f3');
SELECT pg_temp.ok('admin moves the default', (SELECT name FROM sp_warranties WHERE is_default) = '3 years' AND (SELECT count(*) FROM sp_warranties WHERE is_default) = 1);
SELECT sp_set_default_warranty((SELECT id FROM sp_warranties WHERE name = 'Standard warranty'));
UPDATE sp_warranties SET active = false WHERE name = '5 years';
SELECT pg_temp.ok('a retired option cannot become the default', pg_temp.refused($q$SELECT sp_set_default_warranty('23200000-0000-0000-0000-0000000000f5')$q$));

-- Anu (sales): reads, cannot change
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000232b1', false);
SELECT pg_temp.ok('sales reads warranty options and their prices', (SELECT count(*) FROM sp_warranties) = 3 AND (SELECT count(*) FROM sp_warranty_rates) = 3);
SELECT pg_temp.ok('sales cannot add a warranty option', pg_temp.refused($q$INSERT INTO sp_warranties (name) VALUES ('10 years')$q$));
UPDATE sp_warranty_rates SET rate_per_wh = 1;
UPDATE sp_warranties SET name = 'x';
SELECT pg_temp.ok('sales changes no price or option', (SELECT min(rate_per_wh) FROM sp_warranty_rates) = 11.9 AND NOT EXISTS (SELECT 1 FROM sp_warranties WHERE name = 'x'));
SELECT pg_temp.ok('sales cannot set the default', pg_temp.refused($q$SELECT sp_set_default_warranty('23200000-0000-0000-0000-0000000000f3')$q$));

-- Anu sends a price list with the 3 years warranty and quantities
INSERT INTO sp_leads (id, name, phone, location) VALUES
  ('23200000-0000-0000-0000-0000000000a1', 'Ravi', '9000000232', 'Madurai'),
  ('23200000-0000-0000-0000-0000000000a2', 'Siva', '9000000233', 'Salem');
INSERT INTO sp_price_lists (id, lead_id, made_by, made_by_name, list_date, valid_until, sent_how, lead_name, lead_phone, lines, warranty_id, warranty_name, warranty_months, warranty_terms, value_excl_gst, value_with_gst, kwh)
VALUES ('23200000-0000-0000-0000-0000000000d1', '23200000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000232b1', 'Anu', current_date, current_date + 7, 'shared', 'Ravi', '9000000232',
  '[{"pack_id": "23200000-0000-0000-0000-000000000001", "label": "LFP 51.2 V 100 Ah", "quantity": 2, "wh": 5120, "rate_per_wh": 12.6, "price": 64512, "amount": 129024, "gst_pct": 18, "gst": 23224.32, "with_gst": 152248.32}]',
  '23200000-0000-0000-0000-0000000000f3', '3 years', 36, 'Free replacement of a failed cell within 3 years.', 129024, 152248.32, 10.24);
SELECT pg_temp.ok('price list kept with its warranty and value', (SELECT value_excl_gst FROM sp_price_lists WHERE id = '23200000-0000-0000-0000-0000000000d1') = 129024);
SELECT pg_temp.ok('value and kWh both or none', pg_temp.refused($q$INSERT INTO sp_price_lists (lead_id, made_by, made_by_name, list_date, valid_until, sent_how, lead_name, lead_phone, lines, value_excl_gst, value_with_gst)
  VALUES ('23200000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000232b1', 'Anu', current_date, current_date + 7, 'shared', 'Ravi', '9', '[{}]', 10, 11)$q$));
SELECT pg_temp.ok('warranty id needs the warranty name', pg_temp.refused($q$INSERT INTO sp_price_lists (lead_id, made_by, made_by_name, list_date, valid_until, sent_how, lead_name, lead_phone, lines, warranty_id)
  VALUES ('23200000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000232b1', 'Anu', current_date, current_date + 7, 'shared', 'Ravi', '9', '[{}]', '23200000-0000-0000-0000-0000000000f3')$q$));
-- an expired one, sent earlier
INSERT INTO sp_price_lists (id, lead_id, made_by, made_by_name, list_date, valid_until, sent_how, lead_name, lead_phone, lines, warranty_id, warranty_name, value_excl_gst, value_with_gst, kwh)
VALUES ('23200000-0000-0000-0000-0000000000d2', '23200000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000232b1', 'Anu', current_date - 20, current_date - 13, 'shared', 'Ravi', '9000000232',
  '[{"pack_id": "23200000-0000-0000-0000-000000000001", "quantity": 1}]', '23200000-0000-0000-0000-0000000000f3', '3 years', 64512, 76124.16, 5.12);

-- Order from the price list: the warranty's price makes the list value
SELECT sp_place_order('23200000-0000-0000-0000-0000000000a1', current_date, 125000, 'from the list',
  '[{"pack_id":"23200000-0000-0000-0000-000000000001","quantity":2}]'::jsonb, NULL, '23200000-0000-0000-0000-0000000000d1') IS NOT NULL AS placed \gset
SELECT pg_temp.ok('order placed from the price list keeps the list and its warranty',
  (SELECT count(*) FROM sp_orders WHERE price_list_id = '23200000-0000-0000-0000-0000000000d1' AND warranty_id = '23200000-0000-0000-0000-0000000000f3' AND warranty_name = '3 years') = 1);
SELECT pg_temp.ok('list value at the 3 years price (2 × 51.2 × 100 × 12.6)', (SELECT list_value FROM sp_orders WHERE price_list_id = '23200000-0000-0000-0000-0000000000d1') = 129024
  AND (SELECT list_unit_price FROM sp_order_lines l JOIN sp_orders o ON o.id = l.order_id WHERE o.price_list_id = '23200000-0000-0000-0000-0000000000d1') = 64512);
SELECT pg_temp.ok('one order per price list', pg_temp.refused($q$SELECT sp_place_order('23200000-0000-0000-0000-0000000000a1', current_date, 1, null, '[{"pack_id":"23200000-0000-0000-0000-000000000001","quantity":1}]'::jsonb, NULL, '23200000-0000-0000-0000-0000000000d1')$q$));
SELECT pg_temp.ok('an expired price list cannot become an order', pg_temp.refused($q$SELECT sp_place_order('23200000-0000-0000-0000-0000000000a1', current_date, 1, null, '[{"pack_id":"23200000-0000-0000-0000-000000000001","quantity":1}]'::jsonb, NULL, '23200000-0000-0000-0000-0000000000d2')$q$));
SELECT pg_temp.ok('a price list of another lead refused', pg_temp.refused($q$SELECT sp_place_order('23200000-0000-0000-0000-0000000000a2', current_date, 1, null, '[{"pack_id":"23200000-0000-0000-0000-000000000001","quantity":1}]'::jsonb, NULL, '23200000-0000-0000-0000-0000000000d1')$q$));
SELECT pg_temp.ok('a retired warranty cannot be sold on a new order', pg_temp.refused($q$SELECT sp_place_order('23200000-0000-0000-0000-0000000000a2', current_date, 1, null, '[{"pack_id":"23200000-0000-0000-0000-000000000001","quantity":1}]'::jsonb, '23200000-0000-0000-0000-0000000000f5', NULL)$q$));

-- Order without a price list or warranty: the default warranty prices it
SELECT sp_place_order('23200000-0000-0000-0000-0000000000a2', current_date, 60000, null,
  '[{"pack_id":"23200000-0000-0000-0000-000000000001","quantity":1}]'::jsonb) IS NOT NULL AS placed2 \gset
SELECT pg_temp.ok('no warranty given: the default warranty and its price', (SELECT warranty_name || ' ' || list_value FROM sp_orders WHERE lead_id = '23200000-0000-0000-0000-0000000000a2') = 'Standard warranty 60928.00');
-- NMC has no Standard warranty price: no list value
SELECT sp_place_order('23200000-0000-0000-0000-0000000000a2', current_date, 50000, null,
  '[{"pack_id":"23200000-0000-0000-0000-000000000002","quantity":1}]'::jsonb) IS NOT NULL AS placed3 \gset
SELECT pg_temp.ok('no price for the warranty and chemistry: list value empty', EXISTS (SELECT 1 FROM sp_orders WHERE lead_id = '23200000-0000-0000-0000-0000000000a2' AND list_value IS NULL));
SELECT pg_temp.ok('the warranty of an order cannot be changed', pg_temp.refused($q$UPDATE sp_orders SET warranty_id = '23200000-0000-0000-0000-0000000000f3', warranty_name = '3 years' WHERE lead_id = '23200000-0000-0000-0000-0000000000a2'$q$));
SELECT pg_temp.ok('an order cannot be moved to another price list', pg_temp.refused($q$UPDATE sp_orders SET price_list_id = '23200000-0000-0000-0000-0000000000d2' WHERE price_list_id = '23200000-0000-0000-0000-0000000000d1'$q$));
UPDATE sp_orders SET value_excl_gst = 126000 WHERE price_list_id = '23200000-0000-0000-0000-0000000000d1';
SELECT pg_temp.ok('the order value can still be changed', (SELECT value_excl_gst FROM sp_orders WHERE price_list_id = '23200000-0000-0000-0000-0000000000d1') = 126000);

-- No sales access: nothing
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000232c1', false);
SELECT pg_temp.ok('no sales role: no warranty options or prices', (SELECT count(*) FROM sp_warranties) = 0 AND (SELECT count(*) FROM sp_warranty_rates) = 0);
RESET ROLE;
