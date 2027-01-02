-- Dealers behaviour test (supermarket phase 4): login linked to a dealer, own batteries only, the sale with the signed
-- warranty card, the warranty from the day of sale, a follow-up every 3 months, and who may see and do what.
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
CREATE FUNCTION pg_temp.be(who text) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000005c00' || who, false) $$;

INSERT INTO role_catalog (role, label) VALUES ('t_sales_mgr', 'Sales manager') ON CONFLICT DO NOTHING;
INSERT INTO role_permissions (role, permission, resource) VALUES ('t_sales_mgr', 'admin_sales', 'sales');
INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-0000-0000-0000005c00a1', 'a@example.com'),   -- dealer A
  ('00000000-0000-0000-0000-0000005c00a2', 'b@example.com'),   -- dealer B
  ('00000000-0000-0000-0000-0000005c00a3', 'c@example.com'),   -- dealer, not linked
  ('00000000-0000-0000-0000-0000005c00b1', 'm@example.com'),   -- sales manager
  ('00000000-0000-0000-0000-0000005c00c1', 's@example.com');   -- sales
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000005c00a1', 'dealer'), ('00000000-0000-0000-0000-0000005c00a2', 'dealer'), ('00000000-0000-0000-0000-0000005c00a3', 'dealer'),
  ('00000000-0000-0000-0000-0000005c00b1', 't_sales_mgr'), ('00000000-0000-0000-0000-0000005c00c1', 'sales');
INSERT INTO contacts (id, contact_type, company_name, contact_name) VALUES
  ('70000000-0000-0000-0000-0000005c00a1', 'customer', 'Dealer A', 'Anbu'), ('70000000-0000-0000-0000-0000005c00a2', 'customer', NULL, 'Dealer B');
INSERT INTO sp_packs (id, chemistry, voltage_v, capacity_ah) VALUES ('40000000-0000-0000-0000-0000005c0001', 'LFP', 61.1, 31);
INSERT INTO sm_blocks (id, number, customer_name, status, expires_at, blocked_by) VALUES
  ('60000000-0000-0000-0000-0000005c0001', 'BL-T-1', 'A', 'dispatched', now(), '00000000-0000-0000-0000-0000005c00c1'),
  ('60000000-0000-0000-0000-0000005c0002', 'BL-T-2', 'B', 'dispatched', now(), '00000000-0000-0000-0000-0000005c00c1');
INSERT INTO sm_block_lines (block_id, pack_model_id, wanted, blocked) VALUES ('60000000-0000-0000-0000-0000005c0001', '40000000-0000-0000-0000-0000005c0001', 4, 4), ('60000000-0000-0000-0000-0000005c0002', '40000000-0000-0000-0000-0000005c0001', 1, 1);
INSERT INTO bi_dispatches (id, number, block_id, customer_name, contact_id, dispatched_at) VALUES
  ('80000000-0000-0000-0000-0000005c00a1', 'DS-T-1', '60000000-0000-0000-0000-0000005c0001', 'A', '70000000-0000-0000-0000-0000005c00a1', now() - interval '400 days'),
  ('80000000-0000-0000-0000-0000005c00a2', 'DS-T-2', '60000000-0000-0000-0000-0000005c0002', 'B', '70000000-0000-0000-0000-0000005c00a2', now());
INSERT INTO bi_dispatch_lines (dispatch_id, pack_model_id, quantity, gst_pct) VALUES
  ('80000000-0000-0000-0000-0000005c00a1', '40000000-0000-0000-0000-0000005c0001', 3, 18), ('80000000-0000-0000-0000-0000005c00a2', '40000000-0000-0000-0000-0000005c0001', 1, 18);
INSERT INTO sm_units (id, number, serial, pack_model_id, stage, status, ended_at, dispatch_id)
SELECT ('90000000-0000-0000-0000-0000005c000' || n)::uuid, 'T-' || n, 'GN-T-' || n, '40000000-0000-0000-0000-0000005c0001', 'finished', 'dispatched', now(),
       CASE WHEN n < 4 THEN '80000000-0000-0000-0000-0000005c00a1'::uuid ELSE '80000000-0000-0000-0000-0000005c00a2' END FROM generate_series(1, 4) n;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql AS $$ SELECT ('90000000-0000-0000-0000-0000005c000' || n)::uuid $$;
CREATE FUNCTION pg_temp.card(n int, f int DEFAULT 1) RETURNS text LANGUAGE sql AS $$ SELECT pg_temp.u(n) || '/a0000000-0000-0000-0000-00000000000' || f || '.jpg' $$;
CREATE FUNCTION pg_temp.day() RETURNS date LANGUAGE sql AS $$ SELECT (timezone('Asia/Kolkata', now()))::date $$;
CREATE FUNCTION pg_temp.sale(n int, over jsonb DEFAULT '{}') RETURNS text LANGUAGE sql AS $$
  SELECT format('SELECT dl_register_sale(%L, %L)', pg_temp.u(n), jsonb_build_object('name', 'Ravi', 'phone', '90000 00001', 'address', '1 Sample Street, Salem', 'sold_on', pg_temp.day(), 'card_path', pg_temp.card(n)) || over) $$;
CREATE FUNCTION pg_temp.bat(n int) RETURNS jsonb LANGUAGE sql AS $$ SELECT b FROM jsonb_array_elements(dl_batteries()->'batteries') b WHERE b->>'id' = pg_temp.u(n)::text $$;
CREATE FUNCTION pg_temp.sees() RETURNS text LANGUAGE sql AS $$ SELECT COALESCE(string_agg(right(b->>'serial', 1), '' ORDER BY b->>'serial'), '') FROM jsonb_array_elements(dl_batteries()->'batteries') b $$;
CREATE FUNCTION pg_temp.next(n int) RETURNS text LANGUAGE sql AS $$ SELECT pg_temp.bat(n)->'sale'->>'next_follow_up' $$;
CREATE FUNCTION pg_temp.sale_id(n int) RETURNS uuid LANGUAGE sql AS $$ SELECT (pg_temp.bat(n)->'sale'->>'id')::uuid $$;
CREATE FUNCTION pg_temp.months(n int) RETURNS date LANGUAGE sql AS $$ SELECT (pg_temp.day() + make_interval(months => n))::date $$;
SELECT pg_temp.ok('signed-out users cannot call any dealer function; nobody calls the internal ones',
  NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'dl\_%' AND has_function_privilege('anon', p.oid, 'EXECUTE'))
  AND NOT has_function_privilege('authenticated', 'dl_check_customer(text, text, text, text)', 'EXECUTE') AND NOT has_function_privilege('authenticated', 'dl_dealer()', 'EXECUTE'));
SELECT set_config('request.jwt.claim.role', 'authenticated', false) IS NULL;
SET ROLE authenticated;

-- Logins
SELECT pg_temp.be('a1');
SELECT pg_temp.ok('a dealer login that is not linked sees nothing', pg_temp.sees() = '' AND dl_can('dealer') AND NOT dl_can('manage') AND dl_batteries()->>'dealer' IS NULL);
SELECT pg_temp.ok('a dealer cannot link a login', pg_temp.error_of($q$SELECT dl_link_login('00000000-0000-0000-0000-0000005c00a1', '70000000-0000-0000-0000-0000005c00a2')$q$) LIKE 'Only the sales admin%');
SELECT pg_temp.be('c1');
SELECT pg_temp.ok('a salesperson neither links, lists logins nor sees dealers'' batteries', pg_temp.error_of($q$SELECT dl_link_login('00000000-0000-0000-0000-0000005c00a1', '70000000-0000-0000-0000-0000005c00a1')$q$) LIKE 'Only the sales admin%' AND NOT EXISTS (SELECT 1 FROM dl_login_list()) AND pg_temp.sees() = '');
SELECT pg_temp.be('b1');
SELECT pg_temp.ok('the sales admin lists the dealer logins', (SELECT count(*) FROM dl_login_list() WHERE contact_id IS NULL AND email LIKE '_@example.com') = 3);
SELECT pg_temp.ok('only a login with the Dealer role can be linked', pg_temp.error_of($q$SELECT dl_link_login('00000000-0000-0000-0000-0000005c00c1', '70000000-0000-0000-0000-0000005c00a1')$q$) LIKE '%Dealer role%');
SELECT dl_link_login('00000000-0000-0000-0000-0000005c00a1', '70000000-0000-0000-0000-0000005c00a1'), dl_link_login('00000000-0000-0000-0000-0000005c00a2', '70000000-0000-0000-0000-0000005c00a2');
SELECT pg_temp.ok('the sales admin sees every dealer''s batteries', pg_temp.sees() = '1234' AND pg_temp.bat(1)->>'dealer_name' = 'Dealer A');
SELECT pg_temp.ok('the sales admin does not register a sale', pg_temp.error_of(pg_temp.sale(1)) LIKE '%not linked to a dealer%');

-- Sale
SELECT pg_temp.be('a1');
SELECT pg_temp.ok('a dealer sees the own batteries only', pg_temp.sees() = '123' AND dl_batteries()->>'dealer' = 'Dealer A');
SELECT pg_temp.ok('a dealer cannot read the tables, prices or the customer list', (SELECT count(*) FROM dl_sales) + (SELECT count(*) FROM dl_logins) + (SELECT count(*) FROM sm_units) + (SELECT count(*) FROM bi_dispatches) + (SELECT count(*) FROM contacts) + (SELECT count(*) FROM sp_rates) + (SELECT count(*) FROM sp_packs) + (SELECT count(*) FROM dl_entered) = 0
  AND NOT EXISTS (SELECT 1 FROM bi_dispatch_list()) AND NOT EXISTS (SELECT 1 FROM bi_orders()) AND NOT EXISTS (SELECT 1 FROM sm_stock()));
SELECT pg_temp.ok('no sale while the warranty is not on the order', pg_temp.error_of(pg_temp.sale(1)) LIKE 'Genie has not set the warranty of this battery%');
RESET ROLE;
INSERT INTO sp_packs (id, chemistry, voltage_v, capacity_ah) VALUES ('40000000-0000-0000-0000-0000005c0002', 'NMC', 49.3, 27);
DO $$ BEGIN IF to_regclass('storage.objects') IS NOT NULL THEN
  ALTER TABLE storage.objects DISABLE TRIGGER USER;
  INSERT INTO storage.objects (bucket_id, name) SELECT 'dealer-warranty-cards', pg_temp.card(n, f) FROM generate_series(1, 3) n, generate_series(1, 2) f;
END IF; END $$;
SET ROLE authenticated;
SELECT pg_temp.be('b1');
CREATE FUNCTION pg_temp.terms(price text, r int, v int) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.error_of(format('SELECT bi_set_order_terms(%L, %L, %L, %L)', '60000000-0000-0000-0000-0000005c0001', '70000000-0000-0000-0000-0000005c00a1', jsonb_build_object('40000000-0000-0000-0000-0000005c0001', price), jsonb_build_object('40000000-0000-0000-0000-0000005c0001', jsonb_build_object('replacement', r, 'service', v)))) $$;
SELECT pg_temp.ok('the warranty of the order is that of the batteries of the dealer', pg_temp.terms('30000', 24, 12) IS NULL AND (pg_temp.bat(1)->>'warranty_months')::int = 36 AND (pg_temp.bat(1)->>'replacement_months')::int = 24);
SELECT pg_temp.be('a1');
SELECT pg_temp.ok('another dealer''s battery is not found', pg_temp.error_of(pg_temp.sale(4)) = 'Battery not found.');
SELECT pg_temp.ok('name, mobile, address and card photo are a must', pg_temp.error_of(pg_temp.sale(1, '{"name": " "}')) LIKE '%customer name%' AND pg_temp.error_of(pg_temp.sale(1, '{"phone": "12345"}')) LIKE '%mobile%'
  AND pg_temp.error_of(pg_temp.sale(1, '{"address": ""}')) LIKE '%address%' AND pg_temp.error_of(pg_temp.sale(1, '{"card_path": null}')) LIKE '%signed warranty card%');
SELECT pg_temp.ok('a card photo of another battery is refused', pg_temp.error_of(pg_temp.sale(1, jsonb_build_object('card_path', pg_temp.card(2)))) LIKE '%signed warranty card%');
SELECT pg_temp.ok('a card photo that was not uploaded is refused', pg_temp.error_of(pg_temp.sale(1, jsonb_build_object('card_path', pg_temp.card(1, 9)))) LIKE '%was not saved%');
SELECT pg_temp.ok('no date in the future, before the dispatch or missing', pg_temp.error_of(pg_temp.sale(1, jsonb_build_object('sold_on', pg_temp.day() + 1))) LIKE 'Check the date%'
  AND pg_temp.error_of(pg_temp.sale(1, jsonb_build_object('sold_on', pg_temp.day() - 500))) LIKE 'Check the date%' AND pg_temp.error_of(pg_temp.sale(1, '{"sold_on": "x"}')) LIKE 'Check the date%');
SELECT pg_temp.ok('photo rights: own unsold battery only', dl_card_allowed(pg_temp.card(1), true) AND NOT dl_card_allowed(pg_temp.card(4), true) AND NOT dl_card_allowed('x/../y.jpg', true) AND NOT dl_card_allowed(pg_temp.card(1), false));
SELECT pg_temp.ok('a sale is registered', pg_temp.error_of(pg_temp.sale(1)) IS NULL);
SELECT pg_temp.ok('the warranty runs 36 months from the sale; first follow-up after 3 months',
  pg_temp.bat(1)->'sale'->>'warranty_until' = (pg_temp.months(36) - 1)::text AND pg_temp.next(1) = pg_temp.months(3)::text AND pg_temp.bat(1)->'sale'->>'phone' = '9000000001');
SELECT pg_temp.ok('replacement for the first 24 months, service after it', pg_temp.bat(1)->'sale'->>'replacement_until' = (pg_temp.months(24) - 1)::text);
SELECT pg_temp.ok('a battery is sold once; its card is fixed', pg_temp.error_of(pg_temp.sale(1)) LIKE '%already registered%' AND NOT dl_card_allowed(pg_temp.card(1), true) AND dl_card_allowed(pg_temp.card(1), false));
SELECT pg_temp.ok('a sale entered late starts with the next 3-month day, not a missed one', pg_temp.error_of(pg_temp.sale(2, jsonb_build_object('sold_on', pg_temp.day() - 200))) IS NULL
  AND pg_temp.next(2)::date BETWEEN pg_temp.day() AND pg_temp.months(3));
SELECT pg_temp.ok('the dealer corrects the customer', pg_temp.error_of(format('SELECT dl_change_customer(%L, %L)', pg_temp.sale_id(1), '{"name": "Ravi K", "phone": "+919000000002", "address": "2 Sample Street"}')) IS NULL AND pg_temp.bat(1)->'sale'->>'name' = 'Ravi K');

-- Another dealer
CREATE TEMP TABLE ids AS SELECT pg_temp.sale_id(1) AS s1;
SELECT pg_temp.be('a2');
SELECT pg_temp.ok('another dealer neither sees, changes, follows up nor opens the card', pg_temp.sees() = '4' AND NOT dl_card_allowed(pg_temp.card(1), false)
  AND pg_temp.error_of(format('SELECT dl_follow_up(%L, ''call'', ''ok'', NULL)', (SELECT s1 FROM ids))) = 'Sale not found.'
  AND pg_temp.error_of(format('SELECT dl_change_customer(%L, %L)', (SELECT s1 FROM ids), '{"name": "X", "phone": "9000000009", "address": "X"}')) = 'Sale not found.');
SELECT pg_temp.ok('a dealer cannot cancel a sale', pg_temp.error_of(format('SELECT dl_cancel_sale(%L, ''x'')', (SELECT s1 FROM ids))) LIKE 'Only the sales admin%');

-- Follow-ups
CREATE FUNCTION pg_temp.fu(result text, note text DEFAULT NULL) RETURNS text LANGUAGE sql AS $$ SELECT pg_temp.error_of(format('SELECT dl_follow_up(%L, ''call'', %L, %L)', (SELECT s1 FROM ids), result, note)) $$;
CREATE FUNCTION pg_temp.due(d date) RETURNS void LANGUAGE plpgsql AS $$ BEGIN
  UPDATE dl_sales SET sold_on = (d - interval '3 months')::date, next_follow_up = d WHERE id = (SELECT s1 FROM ids);
  IF NOT FOUND THEN RAISE EXCEPTION 'test: the due day was not moved'; END IF;
END $$;
SELECT pg_temp.be('a1');
SELECT pg_temp.ok('a contact long before the due day is only noted', pg_temp.fu('ok') IS NULL AND pg_temp.next(1) = pg_temp.months(3)::text AND jsonb_array_length(pg_temp.bat(1)->'sale'->'contacts') = 1);
RESET ROLE; SELECT pg_temp.due(pg_temp.day() - 5); SET ROLE authenticated;
SELECT pg_temp.ok('no answer: it stays due', pg_temp.fu('no_answer') IS NULL AND pg_temp.next(1) = (pg_temp.day() - 5)::text);
SELECT pg_temp.ok('a problem needs a note', pg_temp.fu('problem') LIKE 'Type what%' AND pg_temp.fu('maybe') LIKE 'Choose what%');
SELECT pg_temp.ok('spoken: the next is due 3 months on', pg_temp.fu('problem', 'Range is low') IS NULL AND pg_temp.next(1)::date BETWEEN pg_temp.day() + 80 AND pg_temp.day() + 90
  AND pg_temp.bat(1)->'sale'->'contacts'->0->>'note' = 'Range is low');
RESET ROLE; SELECT pg_temp.due(pg_temp.day() - 75); SET ROLE authenticated;
SELECT pg_temp.ok('a very late one is not asked again within 30 days', pg_temp.fu('ok') IS NULL AND pg_temp.next(1)::date > pg_temp.day() + 30);
RESET ROLE; UPDATE dl_sales SET warranty_until = pg_temp.day() + 40, replacement_until = pg_temp.day() + 40, next_follow_up = pg_temp.day() WHERE id = (SELECT s1 FROM ids); SELECT pg_temp.due(pg_temp.day()); SET ROLE authenticated;
SELECT pg_temp.ok('none after the warranty ends', pg_temp.fu('ok') IS NULL AND pg_temp.next(1) IS NULL);
RESET ROLE; SELECT pg_temp.due(pg_temp.day()); UPDATE dl_sales SET warranty_until = pg_temp.months(30) WHERE id = (SELECT s1 FROM ids); SET ROLE authenticated;
SELECT pg_temp.ok('a customer who does not want it is left alone', pg_temp.fu('stop') IS NULL AND pg_temp.next(1) IS NULL);

-- Sales admin
SELECT pg_temp.be('b1');
SELECT pg_temp.ok('the warranty of a sold battery does not change, its price does', pg_temp.terms('30000', 12, 12) LIKE 'The dealer has already sold%' AND pg_temp.terms('29000', 24, 12) IS NULL AND (pg_temp.bat(1)->>'replacement_months')::int = 24);
SELECT pg_temp.ok('the sales admin sees the card and cancels a wrong sale with a reason', dl_card_allowed(pg_temp.card(1), false) AND pg_temp.error_of(format('SELECT dl_cancel_sale(%L, '' '')', (SELECT s1 FROM ids))) LIKE 'Type why%'
  AND pg_temp.error_of(format('SELECT dl_cancel_sale(%L, ''Wrong battery'')', (SELECT s1 FROM ids))) IS NULL AND pg_temp.bat(1)->'sale' = 'null');
SELECT pg_temp.be('a1');
SELECT pg_temp.ok('the battery can be registered again; the old card is closed to the dealer', pg_temp.error_of(pg_temp.sale(1, jsonb_build_object('card_path', pg_temp.card(1, 2)))) IS NULL AND NOT dl_card_allowed(pg_temp.card(1), false));

-- Batteries from before the app
RESET ROLE;
INSERT INTO sm_units (number, serial, pack_model_id, stage, status, ended_at) VALUES
  ('T-8', 'GN-T-8', '40000000-0000-0000-0000-0000005c0001', 'finished', 'dispatched', now()), ('T-9', 'GN-T-9', '40000000-0000-0000-0000-0000005c0001', 'finished', 'in_stock', NULL);
CREATE TEMP TABLE before AS SELECT count(*) AS n FROM sm_units WHERE status = 'in_stock';
GRANT SELECT ON before TO authenticated;
SET ROLE authenticated;
CREATE FUNCTION pg_temp.old(VARIADIC s text[]) RETURNS text LANGUAGE sql AS $$ SELECT pg_temp.error_of(format('SELECT dl_load(%L, %L, %L, 0, 12)', '70000000-0000-0000-0000-0000005c00a1', '40000000-0000-0000-0000-0000005c0002', s)) $$;
CREATE FUNCTION pg_temp.b(serial text) RETURNS jsonb LANGUAGE sql AS $$ SELECT b FROM jsonb_array_elements(dl_batteries()->'batteries') b WHERE b->>'serial' = serial $$;
CREATE FUNCTION pg_temp.sell(serial text, sold date) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.error_of(format('SELECT dl_register_sale(%L, %L)', pg_temp.b(serial)->>'id', jsonb_build_object('name', 'Mala', 'phone', '9000000003', 'address', 'Erode', 'sold_on', sold))) $$;
CREATE FUNCTION pg_temp.unload(serial text) RETURNS text LANGUAGE sql AS $$ SELECT pg_temp.error_of(format('SELECT dl_unload(%L)', pg_temp.b(serial)->>'id')) $$;
SELECT pg_temp.be('a1');
SELECT pg_temp.ok('a dealer neither loads nor removes batteries', pg_temp.old('X-1') LIKE 'Only the sales admin%' AND pg_temp.unload('GN-T-3') LIKE 'Only the sales admin%');
SELECT pg_temp.be('c1');
SELECT pg_temp.ok('nor does a salesperson', pg_temp.old('X-1') LIKE 'Only the sales admin%');
SELECT pg_temp.be('b1');
SELECT pg_temp.ok('the sales admin loads batteries for a dealer; blank lines are left out', pg_temp.old('OLD-1', ' old-2 ', '', 'OLD-3') IS NULL AND pg_temp.b('old-2')->>'dealer_name' = 'Dealer A' AND (pg_temp.b('OLD-1')->>'warranty_months')::int = 12);
SELECT pg_temp.ok('no loading without a warranty', pg_temp.error_of($q$SELECT dl_load('70000000-0000-0000-0000-0000005c00a1', '40000000-0000-0000-0000-0000005c0002', '{X-2}', 0, 0)$q$) LIKE 'Type the warranty%' AND pg_temp.error_of($q$SELECT dl_load('70000000-0000-0000-0000-0000005c00a1', '40000000-0000-0000-0000-0000005c0002', '{X-2}', NULL, 12)$q$) LIKE 'Type the warranty%');
SELECT pg_temp.ok('no serial, the same twice or already loaded is refused, and then nothing is loaded', pg_temp.old(' ') LIKE 'Type the serial%' AND pg_temp.old('OLD-9', 'old-9') LIKE '%already with a dealer%' AND pg_temp.old('OLD-8', 'OLD-2') LIKE '%already with a dealer%' AND pg_temp.b('OLD-9') IS NULL AND pg_temp.b('OLD-8') IS NULL);
SELECT pg_temp.ok('a battery in stock or dispatched in the app is refused', pg_temp.old('GN-T-9') LIKE '%still in stock%' AND pg_temp.old('gn-t-4') LIKE '%already with a dealer%');
SELECT pg_temp.ok('a battery Genie knows as dispatched goes to the dealer with its own model', pg_temp.old('GN-T-8') IS NULL AND pg_temp.b('GN-T-8')->>'chemistry' = 'LFP');
SELECT pg_temp.ok('a battery dispatched in the app cannot be removed this way', pg_temp.unload('GN-T-3') = 'Battery not found.');
SELECT pg_temp.be('a1');
SELECT pg_temp.ok('the dealer sees them', pg_temp.b('OLD-1') IS NOT NULL AND pg_temp.b('OLD-3')->>'loaded_on' = pg_temp.day()::text);
SELECT pg_temp.ok('an older sale is registered without the card; the warranty is that of the battery', pg_temp.sell('OLD-1', pg_temp.day() - 100) IS NULL AND (pg_temp.b('OLD-1')->'sale'->>'warranty_until')::date = (pg_temp.day() - 100 + interval '12 months' - interval '1 day')::date
  AND pg_temp.b('OLD-1')->'sale'->>'card_path' IS NULL AND pg_temp.b('OLD-1')->'sale'->>'next_follow_up' IS NOT NULL);
SELECT pg_temp.ok('a battery with service only has no replacement day', pg_temp.b('OLD-1')->'sale'->>'replacement_until' IS NULL);
SELECT pg_temp.ok('no follow-up when the warranty has already ended', pg_temp.sell('GN-T-8', pg_temp.day() - 2000) IS NULL AND pg_temp.b('GN-T-8')->'sale'->>'next_follow_up' IS NULL);
SELECT pg_temp.ok('a sale from today on needs the card, also for a loaded battery', pg_temp.sell('old-2', pg_temp.day()) LIKE '%signed warranty card%');
RESET ROLE;
CREATE TEMP TABLE o AS SELECT (SELECT id FROM sm_units WHERE serial = 'OLD-1') AS u;
GRANT SELECT ON o TO authenticated;
DO $$ BEGIN IF to_regclass('storage.objects') IS NOT NULL THEN INSERT INTO storage.objects (bucket_id, name) SELECT 'dealer-warranty-cards', u || '/a0000000-0000-0000-0000-000000000001.jpg' FROM o; END IF; END $$;
SET ROLE authenticated;
CREATE FUNCTION pg_temp.add_card() RETURNS text LANGUAGE sql AS $$ SELECT pg_temp.error_of(format('SELECT dl_add_card(%L, %L)', pg_temp.b('OLD-1')->'sale'->>'id', (SELECT u FROM o) || '/a0000000-0000-0000-0000-000000000001.jpg')) $$;
SELECT pg_temp.ok('the card is added later, once', pg_temp.add_card() IS NULL AND pg_temp.b('OLD-1')->'sale'->>'card_path' IS NOT NULL AND pg_temp.add_card() LIKE 'Add a photo%');
SELECT pg_temp.ok('loaded batteries never count as stock', (SELECT count(*) FROM sm_stock()) = 0);
SELECT pg_temp.be('a2');
SELECT pg_temp.ok('another dealer does not see them or sell them', pg_temp.b('OLD-1') IS NULL AND pg_temp.error_of(format('SELECT dl_register_sale(%L, %L)', (SELECT u FROM o), '{"name": "X", "phone": "9000000009", "address": "X"}')) = 'Battery not found.');
SELECT pg_temp.be('b1');
SELECT pg_temp.ok('a battery loaded by mistake is removed, not once it is sold, and can be loaded again', pg_temp.unload('OLD-1') LIKE '%Cancel the sale first%' AND pg_temp.unload('old-2') IS NULL AND pg_temp.b('old-2') IS NULL AND pg_temp.old('OLD-2') IS NULL AND pg_temp.b('OLD-2') IS NOT NULL);
SELECT pg_temp.be('a1');
RESET ROLE;
SELECT pg_temp.ok('the supermarket stock did not change', (SELECT count(*) FROM sm_units WHERE status = 'in_stock') = (SELECT n FROM before));
SET ROLE authenticated;
SELECT pg_temp.be('b1');
SELECT dl_link_login('00000000-0000-0000-0000-0000005c00a1', NULL);
SELECT pg_temp.be('a1');
SELECT pg_temp.ok('an unlinked login sees nothing again', pg_temp.sees() = '');
RESET ROLE;
