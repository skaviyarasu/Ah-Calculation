-- Materials and work order requests behaviour test (supermarket phase 2): material list, stock, recipe, the check before
-- release, reserving and using materials, requests from sales, and who may see and do what.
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
CREATE FUNCTION pg_temp.be(who text) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000005b00' || who, false) $$;
CREATE FUNCTION pg_temp.m(name text) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM mt_materials WHERE mt_materials.name = m.name $$;
-- "on the shelf/reserved"
CREATE FUNCTION pg_temp.mat(n text) RETURNS text LANGUAGE sql AS $$ SELECT trim_scale(on_hand) || '/' || trim_scale(reserved) FROM mt_stock() WHERE material_id = pg_temp.m(n) $$;
CREATE FUNCTION pg_temp.lines(model text, qty int) RETURNS jsonb LANGUAGE sql AS $$ SELECT jsonb_build_array(jsonb_build_object('pack_model_id', '40000000-0000-0000-0000-0000005b00' || model, 'quantity', qty)) $$;
CREATE FUNCTION pg_temp.blk(model text, wanted int, block int) RETURNS jsonb LANGUAGE sql AS $$ SELECT jsonb_build_array(jsonb_build_object('pack_model_id', '40000000-0000-0000-0000-0000005b00' || model, 'wanted', wanted, 'block', block)) $$;
CREATE FUNCTION pg_temp.packs(wo text) RETURNS SETOF mf_packs LANGUAGE sql AS $$ SELECT * FROM mf_packs WHERE work_order_id = current_setting(wo)::uuid ORDER BY number $$;
CREATE FUNCTION pg_temp.run_stages(p uuid, n int) RETURNS void LANGUAGE plpgsql AS $$ BEGIN FOR i IN 1..n LOOP PERFORM mf_start_stage(p); PERFORM mf_finish_stage(p, NULL); END LOOP; END $$;

INSERT INTO role_catalog (role, label) VALUES ('t_sales_mgr', 'Sales manager') ON CONFLICT DO NOTHING;
INSERT INTO role_permissions (role, permission, resource) VALUES ('t_sales_mgr', 'admin_sales', 'sales');
INSERT INTO auth.users (id, raw_user_meta_data) VALUES
  ('00000000-0000-0000-0000-0000005b00a1', '{"full_name": "Asha"}'), ('00000000-0000-0000-0000-0000005b00a2', '{"full_name": "Bala"}'), -- sales
  ('00000000-0000-0000-0000-0000005b00b1', '{"full_name": "Mani"}'),   -- sales manager
  ('00000000-0000-0000-0000-0000005b00c1', '{"full_name": "Devi"}'),   -- production planner
  ('00000000-0000-0000-0000-0000005b00d1', '{"full_name": "Arun"}'),   -- production team
  ('00000000-0000-0000-0000-0000005b00e1', '{"full_name": "Nobody"}'); -- no role
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000005b00a1', 'sales'), ('00000000-0000-0000-0000-0000005b00a2', 'sales'), ('00000000-0000-0000-0000-0000005b00b1', 't_sales_mgr'),
  ('00000000-0000-0000-0000-0000005b00c1', 'production_planner'), ('00000000-0000-0000-0000-0000005b00d1', 'production');
INSERT INTO sp_packs (id, chemistry, voltage_v, capacity_ah, active) VALUES
  ('40000000-0000-0000-0000-0000005b0001', 'LFP', 61.2, 31, true), ('40000000-0000-0000-0000-0000005b0002', 'NMC', 49.4, 27, true), ('40000000-0000-0000-0000-0000005b0003', 'NMC', 49.5, 27, false);
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
SELECT pg_temp.ok('signed-out users cannot call any function; nobody calls the internal ones',
  NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND (p.proname LIKE 'mt\_%' OR p.proname LIKE 'sm\_%' OR p.proname LIKE 'mf\_%request%' OR p.proname = 'mf_new_work_order') AND has_function_privilege('anon', p.oid, 'EXECUTE'))
  AND NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('mt_short_text', 'mt_plan_pack', 'mt_use_pack', 'mf_add_request', 'sm_close_order', 'sm_follow_pack', 'sm_follow_work_order') AND has_function_privilege('authenticated', p.oid, 'EXECUTE')));

-- A work order from before there were recipes
SET ROLE authenticated;
SELECT pg_temp.be('c1');
SELECT set_config('t.old', mf_create_work_order('stock', NULL, NULL, current_date + 5, NULL, pg_temp.lines('01', 1))::text, false) <> '';

-- Material list
SELECT pg_temp.be('d1');
SELECT pg_temp.ok('the production team reads but does not change materials', pg_temp.error_of($q$SELECT mt_save_material(NULL, 'Cell', 'cell', 'pcs')$q$) LIKE 'Only the production planner%');
SELECT pg_temp.be('c1');
SELECT mt_save_material(NULL, '  Cell 3.2 V  15 Ah ', 'cell', 'pcs', 100, true, 100) IS NOT NULL;
SELECT mt_save_material(NULL, 'BMS 30A', 'bms', 'pcs', NULL, true, 20) IS NOT NULL;
SELECT mt_save_material(NULL, 'Nickel strip', 'strip', 'm') IS NOT NULL;
SELECT pg_temp.ok('added with the first count; one not counted yet', pg_temp.mat('Cell 3.2 V 15 Ah') = '100/0' AND pg_temp.mat('Nickel strip') = '0/0' AND (SELECT count(*) = 1 FROM mt_stock() WHERE material_id = pg_temp.m('Nickel strip') AND NOT counted));
SELECT pg_temp.ok('the same name is refused whatever the spaces and capitals', pg_temp.error_of($q$SELECT mt_save_material(NULL, 'bms 30 a', 'bms', 'pcs')$q$) LIKE '%already in the material list%');
SELECT pg_temp.ok('a bad unit, kind or empty name is refused', pg_temp.error_of($q$SELECT mt_save_material(NULL, 'X', 'cell', 'box')$q$) IS NOT NULL AND pg_temp.error_of($q$SELECT mt_save_material(NULL, 'X', 'zzz', 'pcs')$q$) IS NOT NULL AND pg_temp.error_of($q$SELECT mt_save_material(NULL, ' ', 'cell', 'pcs')$q$) LIKE 'Type the name%');
SELECT pg_temp.ok('the unit of a counted material stays', pg_temp.error_of($q$SELECT mt_save_material(pg_temp.m('BMS 30A'), 'BMS 30A', 'bms', 'kg')$q$) LIKE 'The unit cannot change%');
SELECT mt_save_material(pg_temp.m('Nickel strip'), 'Nickel strip', 'strip', 'm', 5.5) IS NOT NULL;

-- Stock by hand
SELECT mt_count(pg_temp.m('Nickel strip'), 12.5);
SELECT mt_add(pg_temp.m('Nickel strip'), 10, 'received', 'Bill 118');
SELECT mt_add(pg_temp.m('Nickel strip'), 0.5, 'returned', NULL);
SELECT pg_temp.ok('first count, received and returned add up', pg_temp.mat('Nickel strip') = '23/0');
SELECT pg_temp.ok('a later count needs a reason', pg_temp.error_of($q$SELECT mt_count(pg_temp.m('Nickel strip'), 20)$q$) LIKE 'Say why%');
SELECT mt_count(pg_temp.m('Nickel strip'), 20, 'Month end count');
SELECT pg_temp.ok('then the shelf is what was counted, and the difference is kept', pg_temp.mat('Nickel strip') = '20/0' AND (SELECT kind = 'count' AND quantity = -3 AND note = 'Month end count' AND person = 'Devi' FROM mt_history(pg_temp.m('Nickel strip')) LIMIT 1));
SELECT pg_temp.ok('nonsense quantities are refused', pg_temp.error_of($q$SELECT mt_add(pg_temp.m('BMS 30A'), 0, 'received')$q$) IS NOT NULL AND pg_temp.error_of($q$SELECT mt_add(pg_temp.m('BMS 30A'), 5, 'used')$q$) IS NOT NULL AND pg_temp.error_of($q$SELECT mt_count(pg_temp.m('BMS 30A'), -1, 'x')$q$) IS NOT NULL);
SELECT pg_temp.ok('tables cannot be written directly', pg_temp.error_of($q$INSERT INTO mt_stock_movements (material_id, kind, quantity) VALUES (pg_temp.m('BMS 30A'), 'received', 5)$q$) IS NOT NULL);
UPDATE mt_stock_movements SET quantity = 9999; DELETE FROM mt_stock_movements;
SELECT pg_temp.ok('nor changed or deleted', pg_temp.mat('Nickel strip') = '20/0');

-- Recipe: 40 cells, 1 BMS, 2.5 m strip
CREATE FUNCTION pg_temp.recipe(c numeric, b numeric, s numeric) RETURNS jsonb LANGUAGE sql AS $$ SELECT jsonb_build_array(
  jsonb_build_object('material_id', pg_temp.m('Cell 3.2 V 15 Ah'), 'quantity', c), jsonb_build_object('material_id', pg_temp.m('BMS 30A'), 'quantity', b), jsonb_build_object('material_id', pg_temp.m('Nickel strip'), 'quantity', s)) $$;
SELECT mt_save_recipe('40000000-0000-0000-0000-0000005b0001', pg_temp.recipe(40, 1, 2.5));
SELECT pg_temp.ok('recipe saved whole; zero, twice and unknown are refused', (SELECT count(*) = 3 FROM mt_bill_of_material_lines)
  AND pg_temp.error_of($q$SELECT mt_save_recipe('40000000-0000-0000-0000-0000005b0001', pg_temp.recipe(0, 1, 1))$q$) LIKE 'Type how much%'
  AND pg_temp.error_of($q$SELECT mt_save_recipe('40000000-0000-0000-0000-0000005b0001', pg_temp.recipe(1, 1, 1) || pg_temp.recipe(1, 1, 1))$q$) LIKE '%twice%'
  AND pg_temp.error_of($q$SELECT mt_save_recipe('40000000-0000-0000-0000-0000005b0001', '[{"material_id":"40000000-0000-0000-0000-0000005b0009","quantity":1}]')$q$) LIKE 'Choose each material%');
SELECT pg_temp.ok('a material in a recipe cannot be taken out of use', pg_temp.error_of($q$SELECT mt_save_material(pg_temp.m('BMS 30A'), 'BMS 30A', 'bms', 'pcs', NULL, false)$q$) LIKE 'This material is still in a battery recipe%');

-- Planner's own work order
SELECT set_config('t.w1', mf_new_work_order('stock', NULL, NULL, current_date + 5, NULL, pg_temp.lines('01', 1))::text, false) <> '';
SELECT pg_temp.ok('enough material: released and reserved', pg_temp.mat('Cell 3.2 V 15 Ah') = '100/40' AND pg_temp.mat('Nickel strip') = '20/2.5');
SELECT pg_temp.ok('two more need 80 cells, 60 are free: refused, and it says what is short',
  pg_temp.error_of($q$SELECT mf_new_work_order('stock', NULL, NULL, current_date + 5, NULL, pg_temp.lines('01', 2))$q$) LIKE 'Material is short: Cell 3.2 V 15 Ah 20 pcs.%');
SELECT pg_temp.ok('nothing is left behind', (SELECT count(*) = 1 FROM mf_requests) AND pg_temp.mat('Cell 3.2 V 15 Ah') = '100/40');
SELECT mf_new_work_order('stock', NULL, NULL, current_date + 5, NULL, pg_temp.lines('01', 2), false) IS NULL;
SELECT pg_temp.ok('kept waiting for material', (SELECT short FROM mf_request_progress() WHERE work_order IS NULL));
SELECT set_config('t.r2', (SELECT id::text FROM mf_requests WHERE status = 'open'), false) <> '';
SELECT pg_temp.ok('waiting reserves nothing', pg_temp.mat('Cell 3.2 V 15 Ah') = '100/40');
SELECT mt_add(pg_temp.m('Cell 3.2 V 15 Ah'), 20, 'received');
SELECT pg_temp.ok('goods received: it can be released now', (SELECT NOT short FROM mf_request_progress() WHERE request_id = current_setting('t.r2')::uuid));
SELECT set_config('t.w2', mf_release_request(current_setting('t.r2')::uuid, current_date + 6)::text, false) <> '';
SELECT pg_temp.ok('released without a reason; a second time is refused', pg_temp.mat('Cell 3.2 V 15 Ah') = '120/120' AND (SELECT short_reason IS NULL FROM mf_requests WHERE id = current_setting('t.r2')::uuid)
  AND pg_temp.error_of($q$SELECT mf_release_request(current_setting('t.r2')::uuid, current_date + 6)$q$) LIKE 'This request is no longer open%');
SELECT set_config('t.w3', mf_new_work_order('customer', 'Selvi EV', NULL, current_date + 5, NULL, pg_temp.lines('01', 1), true, 'Cells come tomorrow')::text, false) <> '';
SELECT pg_temp.ok('released short with a reason, which is kept', pg_temp.mat('Cell 3.2 V 15 Ah') = '120/160' AND (SELECT short_reason = 'Cells come tomorrow' FROM mf_requests WHERE work_order_id = current_setting('t.w3')::uuid));
SELECT pg_temp.ok('a battery without a recipe is not checked', mf_new_work_order('stock', NULL, NULL, current_date + 5, NULL, pg_temp.lines('02', 3)) IS NOT NULL);

-- Using material
SELECT pg_temp.be('d1');
SELECT mf_start_stage((SELECT id FROM pg_temp.packs('t.w1') LIMIT 1)) IS NOT NULL;
SELECT pg_temp.ok('starting assembly takes the material off and ends the reservation', pg_temp.mat('Cell 3.2 V 15 Ah') = '80/120' AND pg_temp.mat('Nickel strip') = '17.5/7.5');
SELECT mf_finish_stage((SELECT id FROM pg_temp.packs('t.w1') LIMIT 1), NULL);
SELECT pg_temp.run_stages((SELECT id FROM pg_temp.packs('t.w1') LIMIT 1), 2);
SELECT pg_temp.ok('later stages take nothing more', pg_temp.mat('Cell 3.2 V 15 Ah') = '80/120' AND (SELECT pack_number LIKE 'WO-%-01' AND quantity = -40 FROM mt_history(pg_temp.m('Cell 3.2 V 15 Ah')) LIMIT 1));
SELECT mf_fail_ageing((SELECT id FROM pg_temp.packs('t.w1') LIMIT 1), '88 %') IS NOT NULL;
SELECT pg_temp.ok('the replacement of a failed pack reserves new material', pg_temp.mat('Cell 3.2 V 15 Ah') = '80/160');
SELECT mf_start_stage((SELECT id FROM pg_temp.packs('t.w1') WHERE status = 'dismantling')) IS NOT NULL;
SELECT pg_temp.ok('dismantling takes nothing', pg_temp.mat('Cell 3.2 V 15 Ah') = '80/160');
SELECT mf_start_stage((SELECT id FROM pg_temp.packs('t.old') LIMIT 1)) IS NOT NULL;
SELECT pg_temp.ok('a pack released before the recipe takes nothing', pg_temp.mat('Cell 3.2 V 15 Ah') = '80/160');
SELECT pg_temp.be('c1');
SELECT mt_save_recipe('40000000-0000-0000-0000-0000005b0001', pg_temp.recipe(42, 1, 2.5));
SELECT pg_temp.be('d1');
SELECT mf_start_stage((SELECT id FROM pg_temp.packs('t.w2') LIMIT 1)) IS NOT NULL;
SELECT pg_temp.ok('released packs keep the recipe of their release', pg_temp.mat('Cell 3.2 V 15 Ah') = '40/120');
SELECT pg_temp.be('c1');
SELECT mf_cancel_work_order(current_setting('t.w2')::uuid, 'Not needed');
SELECT pg_temp.ok('cancelling gives back what was not used yet; its request ends', pg_temp.mat('Cell 3.2 V 15 Ah') = '40/80' AND (SELECT status = 'cancelled' AND cancel_reason = 'Work order cancelled: Not needed' FROM mf_requests WHERE id = current_setting('t.r2')::uuid));
SELECT pg_temp.be('d1');
SELECT mf_start_stage((SELECT id FROM pg_temp.packs('t.w3') LIMIT 1)) IS NOT NULL;
SELECT mf_start_stage((SELECT id FROM pg_temp.packs('t.w1') WHERE status = 'in_line')) IS NOT NULL;
SELECT pg_temp.ok('a wrong count never stops the line: the stock goes below zero', pg_temp.mat('Cell 3.2 V 15 Ah') = '-40/0');
SELECT pg_temp.be('c1');
SELECT mt_count(pg_temp.m('Cell 3.2 V 15 Ah'), 0, 'Shelf is empty');
SELECT pg_temp.ok('until it is counted again', pg_temp.mat('Cell 3.2 V 15 Ah') = '0/0');

-- A short order from sales: 1 in stock, 3 wanted
SELECT sm_load('40000000-0000-0000-0000-0000005b0001', 'finished', 1) = 1;
SELECT pg_temp.be('a1');
SELECT set_config('t.b1', sm_block('Ravi Motors', pg_temp.blk('01', 3, 1), 'Friday')::text, false) <> '';
SELECT pg_temp.ok('blocking makes no request yet', NOT EXISTS (SELECT 1 FROM mf_requests));
SELECT pg_temp.ok('a date in the past is refused', pg_temp.error_of($q$SELECT sm_confirm_block(current_setting('t.b1')::uuid, current_date - 2)$q$) LIKE '%past%');
SELECT sm_confirm_block(current_setting('t.b1')::uuid, current_date + 9);
SELECT pg_temp.ok('confirming sends the 2 missing batteries to the planner', (SELECT r.status = 'open' AND r.customer_name = 'Ravi Motors' AND r.needed_on = current_date + 9 AND r.note = 'Friday' AND r.kind = 'customer' AND l.quantity = 2
  FROM mf_requests r JOIN mf_request_lines l ON l.request_id = r.id WHERE r.block_id = current_setting('t.b1')::uuid));
SELECT pg_temp.ok('sales sees that it waits for material, but no materials', (SELECT short AND asked_by = 'Asha' FROM mf_request_progress()) AND NOT EXISTS (SELECT 1 FROM mt_materials) AND NOT EXISTS (SELECT 1 FROM mt_stock()) AND NOT EXISTS (SELECT 1 FROM mt_bill_of_material_lines) AND NOT EXISTS (SELECT 1 FROM mt_stock_movements));
SELECT pg_temp.ok('sales cannot release or turn down', pg_temp.error_of($q$SELECT mf_release_request((SELECT id FROM mf_requests), current_date + 5, 'x')$q$) LIKE 'Only the production planner%' AND pg_temp.error_of($q$SELECT mf_cancel_request((SELECT id FROM mf_requests), 'x')$q$) LIKE 'Only the production planner%');
SELECT pg_temp.be('a2');
SELECT pg_temp.ok('another salesperson sees nothing of it', NOT EXISTS (SELECT 1 FROM mf_requests) AND NOT EXISTS (SELECT 1 FROM mf_request_lines) AND NOT EXISTS (SELECT 1 FROM mf_request_progress()));
SELECT pg_temp.be('b1');
SELECT pg_temp.ok('the sales manager does', EXISTS (SELECT 1 FROM mf_request_progress() WHERE asked_by = 'Asha'));
SELECT pg_temp.be('c1');
SELECT mt_add(pg_temp.m('Cell 3.2 V 15 Ah'), 500, 'received');
SELECT set_config('t.w4', mf_release_request((SELECT id FROM mf_requests WHERE block_id = current_setting('t.b1')::uuid), current_date + 8)::text, false) <> '';
SELECT sm_dispatch(ARRAY(SELECT id FROM sm_units WHERE block_id = current_setting('t.b1')::uuid));
SELECT pg_temp.ok('the battery in stock left; the order stays open for the rest', (SELECT status = 'confirmed' FROM sm_blocks WHERE id = current_setting('t.b1')::uuid));
SELECT pg_temp.be('d1');
SELECT pg_temp.run_stages((SELECT id FROM pg_temp.packs('t.w4') LIMIT 1), 5);
SELECT pg_temp.run_stages((SELECT id FROM pg_temp.packs('t.w4') OFFSET 1), 4);
SELECT pg_temp.ok('the new batteries come in held for this order', (SELECT count(*) = 2 AND bool_and(NOT reserved) FROM sm_units WHERE block_id = current_setting('t.b1')::uuid AND status = 'in_stock'));
SELECT pg_temp.be('a1');
SELECT pg_temp.ok('sales sees 1 of 2 made, and the date', (SELECT made = 1 AND total = 2 AND promised_on = current_date + 8 AND work_order LIKE 'WO-%' FROM mf_request_progress()));
SELECT pg_temp.be('c1');
SELECT sm_dispatch(ARRAY(SELECT id FROM sm_units WHERE block_id = current_setting('t.b1')::uuid AND status = 'in_stock' AND stage = 'finished'));
SELECT pg_temp.be('d1');
SELECT pg_temp.run_stages((SELECT id FROM pg_temp.packs('t.w4') OFFSET 1), 1);
SELECT pg_temp.be('c1');
SELECT sm_dispatch(ARRAY(SELECT id FROM sm_units WHERE block_id = current_setting('t.b1')::uuid AND status = 'in_stock'));
SELECT pg_temp.ok('the last battery closes the order', (SELECT status = 'dispatched' FROM sm_blocks WHERE id = current_setting('t.b1')::uuid));

-- Nothing in stock at all
SELECT pg_temp.be('a1');
SELECT set_config('t.b2', sm_ask_work_order('Kumar', pg_temp.lines('02', 2), current_date + 4)::text, false) <> '';
SELECT pg_temp.ok('an order with nothing in stock goes straight to the planner', (SELECT b.status = 'confirmed' AND l.wanted = 2 AND l.blocked = 0 FROM sm_blocks b JOIN sm_block_lines l ON l.block_id = b.id WHERE b.id = current_setting('t.b2')::uuid));
SELECT pg_temp.ok('a battery no longer made and an empty order are refused', pg_temp.error_of($q$SELECT sm_ask_work_order('Kumar', pg_temp.lines('03', 2))$q$) LIKE 'NMC 49.5 V 27 Ah is no longer made%'
  AND pg_temp.error_of($q$SELECT sm_ask_work_order('Kumar', '[]')$q$) LIKE 'Add at least one%' AND pg_temp.error_of($q$SELECT sm_ask_work_order('Kumar', NULL)$q$) LIKE 'Add at least one%' AND pg_temp.error_of($q$SELECT sm_ask_work_order('Kumar', pg_temp.lines('02', 501))$q$) IS NOT NULL);
SELECT pg_temp.be('c1');
SELECT mf_cancel_request((SELECT id FROM mf_requests WHERE block_id = current_setting('t.b2')::uuid), 'Model stopped');
SELECT pg_temp.be('a1');
SELECT pg_temp.ok('turned down: the order ends and sales sees why', (SELECT status = 'released' AND end_reason = 'Not made: Model stopped' FROM sm_blocks WHERE id = current_setting('t.b2')::uuid));

-- Sales cancels the order
SELECT set_config('t.b3', sm_ask_work_order('Selvi', pg_temp.lines('02', 1))::text, false) <> '';
SELECT sm_release_block(current_setting('t.b3')::uuid, 'Customer gone');
SELECT pg_temp.ok('before release: the request ends too', (SELECT status = 'cancelled' AND cancel_reason = 'Order cancelled by sales: Customer gone' FROM mf_requests WHERE block_id = current_setting('t.b3')::uuid));
SELECT set_config('t.b4', sm_ask_work_order('Selvi', pg_temp.lines('02', 1))::text, false) <> '';
SELECT pg_temp.be('c1');
SELECT set_config('t.w5', mf_release_request((SELECT id FROM mf_requests WHERE block_id = current_setting('t.b4')::uuid), current_date + 8)::text, false) <> '';
SELECT pg_temp.be('a1');
SELECT sm_release_block(current_setting('t.b4')::uuid, 'Customer gone');
SELECT pg_temp.be('d1');
SELECT pg_temp.run_stages((SELECT id FROM pg_temp.packs('t.w5') LIMIT 1), 5);
SELECT pg_temp.ok('after release: production goes on, the planner sees it, and the battery comes in free', (SELECT NOT reserved AND block_id IS NULL AND stage = 'finished' FROM sm_units WHERE mf_pack_id = (SELECT id FROM pg_temp.packs('t.w5') LIMIT 1))
  AND (SELECT order_cancelled FROM mf_request_progress() p JOIN mf_requests r ON r.id = p.request_id WHERE r.block_id = current_setting('t.b4')::uuid));
SELECT pg_temp.be('a1');
SELECT pg_temp.ok('with free stock sales must block it first', pg_temp.error_of($q$SELECT sm_ask_work_order('Kumar', pg_temp.lines('02', 2))$q$) LIKE 'There is free stock now%');

-- The planner cancels the work order of a sales order
SELECT set_config('t.b5', sm_ask_work_order('Kumar', pg_temp.lines('01', 1))::text, false) <> '';
SELECT pg_temp.be('c1');
SELECT set_config('t.w6', mf_release_request((SELECT id FROM mf_requests WHERE block_id = current_setting('t.b5')::uuid), current_date + 8)::text, false) <> '';
SELECT mf_cancel_work_order(current_setting('t.w6')::uuid, 'Machine down');
SELECT pg_temp.ok('the order ends with the reason', (SELECT status = 'released' AND end_reason = 'Work order cancelled: Machine down' FROM sm_blocks WHERE id = current_setting('t.b5')::uuid));

SELECT pg_temp.be('e1');
SELECT pg_temp.ok('a user without a role sees and does nothing', NOT EXISTS (SELECT 1 FROM mt_stock()) AND NOT EXISTS (SELECT 1 FROM mt_materials) AND NOT EXISTS (SELECT 1 FROM mt_pack_materials) AND NOT EXISTS (SELECT 1 FROM mf_requests) AND NOT EXISTS (SELECT 1 FROM mf_request_progress())
  AND pg_temp.error_of($q$SELECT mf_new_work_order('stock', NULL, NULL, current_date + 5, NULL, pg_temp.lines('02', 1))$q$) IS NOT NULL AND pg_temp.error_of($q$SELECT sm_ask_work_order('K', pg_temp.lines('02', 1))$q$) IS NOT NULL);
RESET ROLE;
