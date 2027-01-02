-- Billing behaviour test (supermarket phase 3): customer and price on an order, one entry to bill per dispatch (also when
-- only a part left), the Busy invoice number, customer work orders, and who may see and do what.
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
CREATE FUNCTION pg_temp.be(who text) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000005a00' || who, false) $$;
-- "free/blocked/reserved" of a model at a stage
CREATE FUNCTION pg_temp.stock(model text, s text) RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE((SELECT free || '/' || blocked || '/' || reserved FROM sm_stock() WHERE pack_model_id = ('40000000-0000-0000-0000-0000005a00' || model)::uuid AND stage = s), 'none') $$;
CREATE FUNCTION pg_temp.line(model text, wanted int, block int) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_array(jsonb_build_object('pack_model_id', '40000000-0000-0000-0000-0000005a00' || model, 'wanted', wanted, 'block', block)) $$;

INSERT INTO role_catalog (role, label) VALUES ('t_sales_mgr', 'Sales manager') ON CONFLICT DO NOTHING;
INSERT INTO role_permissions (role, permission, resource) VALUES ('t_sales_mgr', 'admin_sales', 'sales');
INSERT INTO auth.users (id, raw_user_meta_data) VALUES
  ('00000000-0000-0000-0000-0000005a00a1', '{"full_name": "Asha"}'),   -- sales
  ('00000000-0000-0000-0000-0000005a00a2', '{"full_name": "Bala"}'),   -- sales
  ('00000000-0000-0000-0000-0000005a00b1', '{"full_name": "Mani"}'),   -- sales manager
  ('00000000-0000-0000-0000-0000005a00c1', '{"full_name": "Devi"}'),   -- production planner
  ('00000000-0000-0000-0000-0000005a00d1', '{"full_name": "Arun"}'),   -- production team
  ('00000000-0000-0000-0000-0000005a00f1', '{"full_name": "Kala"}'),   -- accountant
  ('00000000-0000-0000-0000-0000005a00e1', '{"full_name": "Nobody"}'); -- no role
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000005a00a1', 'sales'), ('00000000-0000-0000-0000-0000005a00a2', 'sales'),
  ('00000000-0000-0000-0000-0000005a00b1', 't_sales_mgr'), ('00000000-0000-0000-0000-0000005a00c1', 'production_planner'),
  ('00000000-0000-0000-0000-0000005a00d1', 'production'), ('00000000-0000-0000-0000-0000005a00f1', 'accountant');
INSERT INTO sp_packs (id, chemistry, voltage_v, capacity_ah) VALUES
  ('40000000-0000-0000-0000-0000005a0001', 'LFP', 61.1, 31), ('40000000-0000-0000-0000-0000005a0002', 'NMC', 49.3, 27);

GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
CREATE FUNCTION pg_temp.run_stages(wo text, n int) RETURNS void LANGUAGE plpgsql AS $$
DECLARE p uuid; BEGIN
  FOR p IN SELECT id FROM mf_packs WHERE work_order_id = wo::uuid AND status = 'in_line' ORDER BY number LOOP
    FOR i IN 1..n LOOP PERFORM mf_start_stage(p); PERFORM mf_finish_stage(p, NULL); END LOOP;
  END LOOP; END $$;
CREATE FUNCTION pg_temp.war(r text, v text, m text DEFAULT '01') RETURNS jsonb LANGUAGE sql AS $$ SELECT jsonb_build_object('40000000-0000-0000-0000-0000005a00' || m, jsonb_build_object('replacement', r, 'service', v)) $$;
CREATE FUNCTION pg_temp.price(a text) RETURNS jsonb LANGUAGE sql AS $$ SELECT jsonb_build_object('40000000-0000-0000-0000-0000005a0001', a) $$;
SELECT pg_temp.ok('signed-out users cannot call any billing function; nobody calls the internal one',
  NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'bi\_%' AND has_function_privilege('anon', p.oid, 'EXECUTE'))
  AND NOT has_function_privilege('authenticated', 'bi_check_terms(uuid, jsonb, jsonb, uuid[])', 'EXECUTE'));
GRANT SELECT ON contacts TO anon;
SELECT set_config('request.jwt.claim.role', 'authenticated', false) IS NULL;
SET ROLE authenticated;

-- Stock and order: 10 ordered, 6 in stock
SELECT pg_temp.be('c1');
DO $$ BEGIN PERFORM sm_load('40000000-0000-0000-0000-0000005a0001', 'finished', 6, ARRAY['GN-1', 'GN-2']); END $$;
SELECT pg_temp.be('a1');
DO $$ BEGIN PERFORM set_config('t.b', sm_block('Ravi Motors', pg_temp.line('01', 10, 6))::text, false); END $$;
DO $$ BEGIN PERFORM set_config('t.c', bi_save_customer(NULL, '{"name":"Ravi Motors","phone":"98400 12345","gstin":"33abcde1234f1z5","city":"Salem","pin":"636001"}')::text, false); END $$;
SELECT pg_temp.ok('sales adds a dealer; phone and GSTIN are tidied', (SELECT company_name = 'Ravi Motors' AND phone = '9840012345' AND gstin = '33ABCDE1234F1Z5' FROM contacts WHERE id = current_setting('t.c')::uuid));
SELECT pg_temp.ok('the same dealer twice is refused', pg_temp.error_of($q$SELECT bi_save_customer(NULL, '{"name":"ravi motors"}')$q$) LIKE 'Ravi Motors is already%' AND pg_temp.error_of($q$SELECT bi_save_customer(NULL, '{"name":"Other","gstin":"33ABCDE1234F1Z5"}')$q$) LIKE 'Ravi Motors is already%');
SELECT pg_temp.ok('wrong GSTIN, phone or PIN is refused', pg_temp.error_of($q$SELECT bi_save_customer(NULL, '{"name":"X","gstin":"33ABC"}')$q$) LIKE 'Check the GSTIN%' AND pg_temp.error_of($q$SELECT bi_save_customer(NULL, '{"name":"X","phone":"12"}')$q$) LIKE 'Check the phone%' AND pg_temp.error_of($q$SELECT bi_save_customer(NULL, '{"name":"X","pin":"0123"}')$q$) LIKE 'Check the PIN%');
SELECT pg_temp.ok('sales cannot change a saved dealer', pg_temp.error_of($q$SELECT bi_save_customer(current_setting('t.c')::uuid, '{"name":"Ravi"}')$q$) LIKE 'Only accounts%');
SELECT pg_temp.ok('a price of 0, text or a missing model is refused', pg_temp.error_of($q$SELECT bi_set_order_terms(current_setting('t.b')::uuid, current_setting('t.c')::uuid, pg_temp.price('0'), pg_temp.war('24', '12'))$q$) LIKE 'Type the price%'
  AND pg_temp.error_of($q$SELECT bi_set_order_terms(current_setting('t.b')::uuid, current_setting('t.c')::uuid, pg_temp.price('12k'), pg_temp.war('24', '12'))$q$) LIKE 'Type the price%' AND pg_temp.error_of($q$SELECT bi_set_order_terms(current_setting('t.b')::uuid, current_setting('t.c')::uuid, '{}', pg_temp.war('24', '12'))$q$) LIKE 'Type the price%'
  AND pg_temp.error_of($q$SELECT bi_set_order_terms(current_setting('t.b')::uuid, NULL, pg_temp.price('9'), pg_temp.war('24', '12'))$q$) LIKE 'Choose the dealer%');
SELECT pg_temp.ok('a warranty that is missing, 0, too long or text is refused', pg_temp.error_of($q$SELECT bi_set_order_terms(current_setting('t.b')::uuid, current_setting('t.c')::uuid, pg_temp.price('9'), '{}')$q$) LIKE 'Type the warranty%' AND pg_temp.error_of($q$SELECT bi_set_order_terms(current_setting('t.b')::uuid, current_setting('t.c')::uuid, pg_temp.price('9'), NULL)$q$) LIKE 'Type the warranty%' AND pg_temp.error_of($q$SELECT bi_set_order_terms(current_setting('t.b')::uuid, current_setting('t.c')::uuid, pg_temp.price('9'), pg_temp.war('0', '0'))$q$) LIKE 'Type the warranty%' AND pg_temp.error_of($q$SELECT bi_set_order_terms(current_setting('t.b')::uuid, current_setting('t.c')::uuid, pg_temp.price('9'), pg_temp.war('200', '100'))$q$) LIKE 'Type the warranty%' AND pg_temp.error_of($q$SELECT bi_set_order_terms(current_setting('t.b')::uuid, current_setting('t.c')::uuid, pg_temp.price('9'), pg_temp.war('2y', '1'))$q$) LIKE 'Type the warranty%' AND pg_temp.error_of($q$SELECT bi_set_order_terms(current_setting('t.b')::uuid, current_setting('t.c')::uuid, pg_temp.price('9'), pg_temp.war('24', NULL))$q$) LIKE 'Type the warranty%');
SELECT pg_temp.be('a2');
SELECT pg_temp.ok('another salesperson cannot set or see it', pg_temp.error_of($q$SELECT bi_set_order_terms(current_setting('t.b')::uuid, current_setting('t.c')::uuid, pg_temp.price('40000'), pg_temp.war('24', '12'))$q$) = 'Order not found.' AND NOT EXISTS (SELECT 1 FROM bi_orders()));
SELECT pg_temp.be('a1');
DO $$ BEGIN PERFORM bi_set_order_terms(current_setting('t.b')::uuid, current_setting('t.c')::uuid, pg_temp.price('40000.50'), pg_temp.war('24', '12')); PERFORM sm_confirm_block(current_setting('t.b')::uuid); END $$;
SELECT pg_temp.ok('the salesperson sees dealer and price on the own order', (SELECT contact_name = 'Ravi Motors' AND prices = pg_temp.price('1') - '40000000-0000-0000-0000-0000005a0001' || '{"40000000-0000-0000-0000-0000005a0001": 40000.50}' AND dispatched = 0 FROM bi_orders()));

-- 4 of 10 leave: billed straight away
SELECT pg_temp.be('c1');
DO $$ BEGIN PERFORM sm_dispatch(ARRAY(SELECT id FROM sm_units WHERE status = 'in_stock' ORDER BY number LIMIT 4)); END $$;
SELECT pg_temp.ok('production sees no prices', NOT EXISTS (SELECT 1 FROM bi_dispatch_list()) AND NOT EXISTS (SELECT 1 FROM bi_orders()) AND NOT EXISTS (SELECT 1 FROM bi_order_prices) AND NOT EXISTS (SELECT 1 FROM bi_dispatch_lines));
SELECT pg_temp.be('a1');
SELECT pg_temp.ok('sales does not see the billing list, but sees 4 left', NOT EXISTS (SELECT 1 FROM bi_dispatch_list()) AND (SELECT dispatched = 4 AND billed = 0 FROM bi_orders()));
SELECT pg_temp.be('e1');
SELECT pg_temp.ok('without a role nothing is seen', NOT EXISTS (SELECT 1 FROM bi_dispatch_list()) AND NOT EXISTS (SELECT 1 FROM bi_orders()));
SELECT pg_temp.be('f1');
SELECT pg_temp.ok('accounts sees 1 dispatch to bill: 4 batteries, price, GST, serials, GSTIN',
  (SELECT count(*) = 1 AND bool_and(number LIKE 'DS-____-0001' AND salesperson = 'Asha' AND contact->>'gstin' = '33ABCDE1234F1Z5' AND (lines->0->>'quantity')::int = 4 AND (lines->0->>'unit_price')::numeric = 40000.50
     AND (lines->0->>'gst_pct')::numeric = 18 AND lines->0->'serials' @> '["GN-1","GN-2"]' AND jsonb_array_length(lines->0->'serials') = 4 AND billed_at IS NULL) FROM bi_dispatch_list()));
DO $$ BEGIN PERFORM set_config('t.d', (SELECT id FROM bi_dispatch_list())::text, false); END $$;
SELECT pg_temp.ok('an invoice number and a date not in the future are needed', pg_temp.error_of($q$SELECT bi_mark_billed(current_setting('t.d')::uuid, ' ', current_date)$q$) LIKE 'Type the invoice%' AND pg_temp.error_of($q$SELECT bi_mark_billed(current_setting('t.d')::uuid, 'G/1', current_date + 2)$q$) LIKE 'Choose the invoice date%');
SELECT pg_temp.ok('accounts cannot change the price', pg_temp.error_of($q$SELECT bi_set_order_terms(current_setting('t.b')::uuid, current_setting('t.c')::uuid, pg_temp.price('1'), pg_temp.war('24', '12'))$q$) = 'Order not found.');
DO $$ BEGIN PERFORM bi_save_customer(current_setting('t.c')::uuid, '{"name":"Ravi Motors","phone":"9840012345","gstin":"33ABCDE1234F1Z5","address":"12 Main Road","city":"Salem","state":"Tamil Nadu","pin":"636001"}'); PERFORM bi_mark_billed(current_setting('t.d')::uuid, 'G/101', current_date - 1); END $$;
SELECT pg_temp.ok('billed with the Busy number; accounts completed the address', (SELECT invoice_no = 'G/101' AND billed_by = 'Kala' AND contact->>'address' = '12 Main Road' FROM bi_dispatch_list()));

-- The price changes for what is not billed yet
SELECT pg_temp.be('c1');
DO $$ BEGIN PERFORM sm_dispatch(ARRAY(SELECT id FROM sm_units WHERE status = 'in_stock')); END $$;
SELECT pg_temp.be('a1');
SELECT pg_temp.ok('sales cannot mark billed', pg_temp.error_of($q$SELECT bi_mark_billed(current_setting('t.d')::uuid, 'X', current_date - 1)$q$) LIKE 'Only accounts%');
DO $$ BEGIN PERFORM bi_set_order_terms(current_setting('t.b')::uuid, current_setting('t.c')::uuid, pg_temp.price('39000'), pg_temp.war('12', '6')); END $$;
SELECT pg_temp.ok('the order shows its warranty', (SELECT warranty->'40000000-0000-0000-0000-0000005a0001' = '{"replacement": 12, "service": 6}' FROM bi_orders()));
SELECT pg_temp.be('b1');
SELECT pg_temp.ok('a new price reaches the unbilled dispatch only', (SELECT string_agg((lines->0->>'quantity') || '@' || (lines->0->>'unit_price'), ',' ORDER BY number) = '4@40000.50,2@39000.00' FROM bi_dispatch_list()));
SELECT pg_temp.ok('each dispatch keeps the warranty of its order; a change reaches the unbilled one only', (SELECT string_agg((lines->0->>'replacement_months') || '+' || (lines->0->>'service_months'), ',' ORDER BY number) = '24+12,12+6' FROM bi_dispatch_list()));
SELECT pg_temp.ok('the order shows 6 left, 4 billed', (SELECT dispatched = 6 AND billed = 4 AND invoices = 'G/101' FROM bi_orders()));

-- An order confirmed without a price (the app version before this one)
SELECT pg_temp.be('c1');
DO $$ BEGIN PERFORM sm_load('40000000-0000-0000-0000-0000005a0001', 'finished', 1); END $$;
SELECT pg_temp.be('a2');
DO $$ BEGIN PERFORM set_config('t.b2', sm_block('Kumar', pg_temp.line('01', 1, 1))::text, false); PERFORM sm_confirm_block(current_setting('t.b2')::uuid); END $$;
SELECT pg_temp.be('c1');
DO $$ BEGIN PERFORM sm_dispatch(ARRAY(SELECT id FROM sm_units WHERE status = 'in_stock')); END $$;
SELECT pg_temp.be('f1');
SELECT pg_temp.ok('no bill without a price', pg_temp.error_of($q$SELECT bi_mark_billed((SELECT id FROM bi_dispatch_list() WHERE customer_name = 'Kumar'), 'G/102', current_date - 1)$q$) LIKE 'The price is missing%');
SELECT pg_temp.be('a2');
DO $$ BEGIN PERFORM bi_set_order_terms(current_setting('t.b2')::uuid, current_setting('t.c')::uuid, pg_temp.price('41000'), pg_temp.war('24', '12')); END $$;
SELECT pg_temp.be('f1');
DO $$ BEGIN PERFORM bi_mark_billed((SELECT id FROM bi_dispatch_list() WHERE customer_name = 'Kumar'), 'G/101', current_date - 1); END $$;
SELECT pg_temp.ok('the price can be added after it left; one invoice may cover two dispatches', (SELECT count(*) = 2 FROM bi_dispatch_list() WHERE invoice_no = 'G/101'));
SELECT pg_temp.be('a2');
SELECT pg_temp.ok('a fully billed order cannot change', pg_temp.error_of($q$SELECT bi_set_order_terms(current_setting('t.b2')::uuid, current_setting('t.c')::uuid, pg_temp.price('1'), pg_temp.war('24', '12'))$q$) LIKE 'This order has ended%');

-- A customer work order of the planner, together with another order in one go
SELECT pg_temp.be('c1');
DO $$ BEGIN PERFORM set_config('t.w', mf_create_work_order('customer', 'Selvi EV', NULL, current_date + 5, NULL, '[{"pack_model_id":"40000000-0000-0000-0000-0000005a0002","quantity":2}]')::text, false); END $$;
SELECT pg_temp.be('d1');
DO $$ BEGIN PERFORM pg_temp.run_stages(current_setting('t.w'), 5); END $$;
SELECT pg_temp.be('c1');
DO $$ BEGIN PERFORM sm_dispatch(ARRAY(SELECT id FROM sm_units WHERE status = 'in_stock')); END $$;
SELECT pg_temp.be('f1');
DO $$ BEGIN PERFORM set_config('t.d2', (SELECT id FROM bi_dispatch_list() WHERE customer_name = 'Selvi EV')::text, false); END $$;
SELECT pg_temp.ok('a customer work order is to bill too', (SELECT block_id IS NULL AND order_number LIKE 'WO-%' AND (lines->0->>'quantity')::int = 2 AND lines->0->>'unit_price' IS NULL FROM bi_dispatch_list() WHERE id = current_setting('t.d2')::uuid));
SELECT pg_temp.ok('accounts cannot set its price', pg_temp.error_of($q$SELECT bi_set_dispatch_terms(current_setting('t.d2')::uuid, current_setting('t.c')::uuid, '{"40000000-0000-0000-0000-0000005a0002": "9"}', pg_temp.war('0', '12', '02'))$q$) LIKE 'Only the sales admin%');
SELECT pg_temp.be('b1');
DO $$ BEGIN PERFORM bi_set_dispatch_terms(current_setting('t.d2')::uuid, current_setting('t.c')::uuid, '{"40000000-0000-0000-0000-0000005a0002": "25000"}', pg_temp.war('0', '12', '02')); END $$;
SELECT pg_temp.ok('the sales admin does', (SELECT (lines->0->>'unit_price')::numeric = 25000 AND (lines->0->>'service_months')::int = 12 AND contact->>'name' = 'Ravi Motors' FROM bi_dispatch_list() WHERE id = current_setting('t.d2')::uuid));

-- The customer list
SELECT pg_temp.ok('signed-in users read the customer list', EXISTS (SELECT 1 FROM contacts)) FROM (SELECT set_config('request.jwt.claim.role', 'authenticated', false)) x;
RESET ROLE;
SET ROLE anon;
SELECT pg_temp.ok('without signing in it cannot be read', NOT EXISTS (SELECT 1 FROM contacts)) FROM (SELECT set_config('request.jwt.claim.role', 'anon', false)) x;
RESET ROLE;
