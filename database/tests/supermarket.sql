-- Supermarket behaviour test (phase 1): first load by hand, refill from the pack line, block for 1 hour, confirm,
-- release, more time, dispatch, corrections, and who may see and do what.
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
  ('00000000-0000-0000-0000-0000005a00e1', '{"full_name": "Nobody"}'); -- no role
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000005a00a1', 'sales'), ('00000000-0000-0000-0000-0000005a00a2', 'sales'),
  ('00000000-0000-0000-0000-0000005a00b1', 't_sales_mgr'), ('00000000-0000-0000-0000-0000005a00c1', 'production_planner'),
  ('00000000-0000-0000-0000-0000005a00d1', 'production');
INSERT INTO sp_packs (id, chemistry, voltage_v, capacity_ah) VALUES
  ('40000000-0000-0000-0000-0000005a0001', 'LFP', 61.1, 31), ('40000000-0000-0000-0000-0000005a0002', 'NMC', 49.3, 27);

GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
SELECT pg_temp.ok('signed-out users cannot call any function; nobody calls the internal ones',
  NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'sm\_%' AND has_function_privilege('anon', p.oid, 'EXECUTE'))
  AND NOT has_function_privilege('authenticated', 'sm_end_expired()', 'EXECUTE'));
SET ROLE authenticated;

-- First load by hand
SELECT pg_temp.be('a1');
SELECT pg_temp.ok('sales cannot load stock', pg_temp.error_of($q$SELECT sm_load('40000000-0000-0000-0000-0000005a0001', 'finished', 5)$q$) LIKE 'Only the production planner%');
SELECT pg_temp.be('c1');
SELECT sm_load('40000000-0000-0000-0000-0000005a0001', 'finished', 4, ARRAY['GN-1', ' GN-2 ', '']) = 4;
SELECT sm_load('40000000-0000-0000-0000-0000005a0001', 'before_packing', 3) = 3;
SELECT pg_temp.ok('planner loaded 4 finished and 3 before packing', pg_temp.stock('01', 'finished') = '4/0/0' AND pg_temp.stock('01', 'before_packing') = '3/0/0');
SELECT pg_temp.ok('each battery has its own number and its serial',
  (SELECT count(DISTINCT number) = 7 AND bool_and(number ~ '^SM-\d{5}$') FROM sm_units) AND (SELECT string_agg(serial, ',' ORDER BY number) = 'GN-1,GN-2' FROM sm_units));
SELECT pg_temp.ok('the same serial is refused', pg_temp.error_of($q$SELECT sm_load('40000000-0000-0000-0000-0000005a0001', 'finished', 1, ARRAY['gn-1'])$q$) LIKE 'Serial number gn-1%'
  AND pg_temp.error_of($q$SELECT sm_load('40000000-0000-0000-0000-0000005a0001', 'finished', 2, ARRAY['X1','x1'])$q$) LIKE 'Serial number%');
SELECT pg_temp.ok('wrong quantity or stage is refused', pg_temp.error_of($q$SELECT sm_load('40000000-0000-0000-0000-0000005a0001', 'finished', 0)$q$) IS NOT NULL
  AND pg_temp.error_of($q$SELECT sm_load('40000000-0000-0000-0000-0000005a0001', 'packing', 1)$q$) IS NOT NULL);

-- Block for 1 hour
SELECT pg_temp.be('a1');
SELECT pg_temp.ok('sales sees the stock but no battery rows', pg_temp.stock('01', 'finished') = '4/0/0' AND NOT EXISTS (SELECT 1 FROM sm_units));
SELECT sm_block('Ravi Motors', pg_temp.line('01', 10, 5), NULL) IS NOT NULL;
SELECT pg_temp.ok('5 blocked: the 4 finished first, then 1 before packing', pg_temp.stock('01', 'finished') = '0/4/0' AND pg_temp.stock('01', 'before_packing') = '2/1/0');
SELECT pg_temp.ok('the block keeps what was wanted and lasts 1 hour',
  (SELECT l.wanted = 10 AND l.blocked = 5 AND b.number LIKE 'BL-____-0001' AND b.expires_at - clock_timestamp() BETWEEN interval '59 min' AND interval '1 hour' FROM sm_blocks b JOIN sm_block_lines l ON l.block_id = b.id));
SELECT pg_temp.ok('the salesperson sees the batteries of the own block', (SELECT count(*) = 5 FROM sm_units));
SELECT pg_temp.be('a2');
SELECT pg_temp.ok('another salesperson cannot take blocked stock', pg_temp.error_of($q$SELECT sm_block('Kumar', pg_temp.line('01', 3, 3))$q$) LIKE 'Only 2 free now of LFP 61.1 V 31 Ah%');
SELECT pg_temp.ok('and nothing is left behind', pg_temp.stock('01', 'before_packing') = '2/1/0');
SELECT pg_temp.ok('another salesperson does not see, confirm or release the block', NOT EXISTS (SELECT 1 FROM sm_blocks) AND NOT EXISTS (SELECT 1 FROM sm_units) AND NOT EXISTS (SELECT 1 FROM sm_block_lines));
RESET ROLE; SELECT set_config('t.b1', (SELECT id::text FROM sm_blocks), false) <> ''; SET ROLE authenticated;
SELECT pg_temp.ok('not by its id either', pg_temp.error_of($q$SELECT sm_confirm_block(current_setting('t.b1')::uuid)$q$) = 'Block not found.' AND pg_temp.error_of($q$SELECT sm_release_block(current_setting('t.b1')::uuid)$q$) = 'Block not found.');
SELECT pg_temp.ok('nor give it more time', pg_temp.error_of($q$SELECT sm_extend_block(current_setting('t.b1')::uuid)$q$) LIKE 'Only the sales admin%');
SELECT pg_temp.ok('empty, zero and nameless blocks are refused', pg_temp.error_of($q$SELECT sm_block('Kumar', '[]')$q$) IS NOT NULL AND pg_temp.error_of($q$SELECT sm_block('Kumar', pg_temp.line('02', 3, 0))$q$) LIKE 'There is no free stock%'
  AND pg_temp.error_of($q$SELECT sm_block(' ', pg_temp.line('01', 1, 1))$q$) LIKE 'Type the dealer%');
SELECT pg_temp.ok('tables cannot be written directly', pg_temp.error_of($q$INSERT INTO sm_units (number, pack_model_id, stage) VALUES ('X', '40000000-0000-0000-0000-0000005a0001', 'finished')$q$) IS NOT NULL);

-- The hour runs out
RESET ROLE; UPDATE sm_blocks SET expires_at = now() - interval '1 second'; SET ROLE authenticated;
SELECT pg_temp.ok('after the hour the stock is free without anyone doing anything', pg_temp.stock('01', 'finished') = '4/0/0' AND pg_temp.stock('01', 'before_packing') = '3/0/0');
SELECT pg_temp.be('a1');
SELECT pg_temp.ok('an ended block cannot be confirmed', pg_temp.error_of($q$SELECT sm_confirm_block(current_setting('t.b1')::uuid)$q$) LIKE 'This block is no longer open%');
SELECT pg_temp.be('b1');
SELECT pg_temp.ok('nor given more time', pg_temp.error_of($q$SELECT sm_extend_block(current_setting('t.b1')::uuid)$q$) LIKE 'This block is no longer open%');
SELECT pg_temp.be('a2');
SELECT set_config('t.b2', sm_block('Kumar', pg_temp.line('01', 5, 5))::text, false) <> '';
SELECT pg_temp.ok('someone else can take it then', pg_temp.stock('01', 'finished') = '0/4/0');
SELECT pg_temp.be('b1');
SELECT pg_temp.ok('the ended block is closed and says why', (SELECT status = 'released' AND end_reason = 'The hour ran out' FROM sm_blocks WHERE id = current_setting('t.b1')::uuid));

-- Sales manager: more time; names
RESET ROLE; UPDATE sm_blocks SET expires_at = now() + interval '5 min' WHERE status = 'blocked'; SET ROLE authenticated;
SELECT sm_extend_block(current_setting('t.b2')::uuid);
SELECT pg_temp.ok('sales manager gives a full hour again and sees who blocked', (SELECT expires_at > now() + interval '55 min' FROM sm_blocks WHERE id = current_setting('t.b2')::uuid) AND (SELECT string_agg(name, ',') = 'Asha,Bala' FROM sm_people()));

-- Confirm
SELECT pg_temp.be('a2');
SELECT sm_confirm_block(current_setting('t.b2')::uuid);
RESET ROLE; UPDATE sm_blocks SET expires_at = now() - interval '1 day' WHERE status = 'confirmed'; SET ROLE authenticated;
SELECT pg_temp.ok('a confirmed order stays reserved after the hour', pg_temp.stock('01', 'finished') = '0/0/4' AND pg_temp.stock('01', 'before_packing') = '2/0/1');
SELECT pg_temp.ok('sales cannot dispatch', pg_temp.error_of($q$SELECT sm_dispatch(ARRAY(SELECT id FROM sm_units WHERE stage = 'finished'))$q$) LIKE 'Only the production planner%');
SELECT pg_temp.ok('cancelling a confirmed order needs a reason', pg_temp.error_of($q$SELECT sm_release_block(current_setting('t.b2')::uuid)$q$) LIKE 'Say why%');

-- Dispatch and packing by hand
SELECT pg_temp.be('c1');
SELECT pg_temp.ok('an unpacked battery cannot be dispatched', pg_temp.error_of($q$SELECT sm_dispatch(ARRAY(SELECT id FROM sm_units WHERE block_id IS NOT NULL))$q$) LIKE 'Only packed batteries%');
SELECT pg_temp.ok('nor free stock', pg_temp.error_of($q$SELECT sm_dispatch(ARRAY(SELECT id FROM sm_units WHERE block_id IS NULL))$q$) LIKE 'Only packed batteries%');
SELECT pg_temp.ok('a held battery cannot be removed', pg_temp.error_of($q$SELECT sm_remove_unit((SELECT id FROM sm_units WHERE block_id IS NOT NULL LIMIT 1), 'x')$q$) LIKE 'This battery is held%');
SELECT sm_dispatch(ARRAY(SELECT id FROM sm_units WHERE block_id IS NOT NULL AND stage = 'finished'));
SELECT pg_temp.ok('4 of 5 dispatched: they left the stock, the order is still open', pg_temp.stock('01', 'finished') = 'none' AND (SELECT status = 'confirmed' FROM sm_blocks WHERE id = current_setting('t.b2')::uuid));
SELECT pg_temp.be('d1');
SELECT sm_mark_packed(ARRAY(SELECT id FROM sm_units WHERE block_id IS NOT NULL AND status = 'in_stock'));
SELECT pg_temp.ok('production team packs the loaded battery; it stays on the order', pg_temp.stock('01', 'finished') = '0/0/1');
SELECT pg_temp.ok('production team cannot load or remove', pg_temp.error_of($q$SELECT sm_load('40000000-0000-0000-0000-0000005a0001', 'finished', 1)$q$) IS NOT NULL AND pg_temp.error_of($q$SELECT sm_remove_unit((SELECT id FROM sm_units LIMIT 1), 'x')$q$) IS NOT NULL);
SELECT pg_temp.be('c1');
SELECT sm_dispatch(ARRAY(SELECT id FROM sm_units WHERE block_id IS NOT NULL AND status = 'in_stock'));
SELECT pg_temp.ok('the last battery closes the order', (SELECT status = 'dispatched' FROM sm_blocks WHERE id = current_setting('t.b2')::uuid));

-- Correct the count
SELECT pg_temp.ok('removing needs a reason', pg_temp.error_of($q$SELECT sm_remove_unit((SELECT id FROM sm_units WHERE status = 'in_stock' LIMIT 1), ' ')$q$) = 'Say why.');
SELECT sm_remove_unit((SELECT id FROM sm_units WHERE status = 'in_stock' LIMIT 1), 'Counted twice');
SELECT pg_temp.ok('removed with reason and person', pg_temp.stock('01', 'before_packing') = '1/0/0' AND (SELECT ended_by = auth.uid() AND removed_reason = 'Counted twice' FROM sm_units WHERE status = 'removed'));

-- Refill from the line: 1 stock work order (2 packs), 1 customer work order (2 packs)
SELECT set_config('t.w1', mf_create_work_order('stock', NULL, NULL, current_date + 5, NULL, '[{"pack_model_id":"40000000-0000-0000-0000-0000005a0002","quantity":2}]')::text, false) <> '';
SELECT set_config('t.w2', mf_create_work_order('customer', 'Selvi EV', NULL, current_date + 5, NULL, '[{"pack_model_id":"40000000-0000-0000-0000-0000005a0002","quantity":2}]')::text, false) <> '';
SELECT pg_temp.be('d1');
CREATE FUNCTION pg_temp.run_stages(wo text, n int) RETURNS void LANGUAGE plpgsql AS $$
DECLARE p uuid; BEGIN
  FOR p IN SELECT id FROM mf_packs WHERE work_order_id = wo::uuid AND status = 'in_line' ORDER BY number LOOP
    FOR i IN 1..n LOOP PERFORM mf_start_stage(p); PERFORM mf_finish_stage(p, NULL); END LOOP;
  END LOOP; END $$;
SELECT pg_temp.run_stages(current_setting('t.w1'), 3);
SELECT pg_temp.ok('packs still in the ageing test are not in the supermarket', pg_temp.stock('02', 'before_packing') = 'none');
SELECT pg_temp.run_stages(current_setting('t.w1'), 1);
SELECT pg_temp.ok('after the ageing test they are before packing, free', pg_temp.stock('02', 'before_packing') = '2/0/0');
SELECT pg_temp.ok('a pack on the line is packed on the line only', pg_temp.error_of($q$SELECT sm_mark_packed(ARRAY(SELECT id FROM sm_units WHERE mf_pack_id IS NOT NULL))$q$) LIKE 'This battery is on the production line%');
SELECT pg_temp.be('a1');
SELECT set_config('t.b3', sm_block('Ravi Motors', pg_temp.line('02', 1, 1))::text, false) <> '';
SELECT pg_temp.be('d1');
SELECT pg_temp.run_stages(current_setting('t.w1'), 1);
SELECT pg_temp.ok('packing moves them to finished; the block stays on its battery', pg_temp.stock('02', 'finished') = '1/1/0' AND pg_temp.stock('02', 'before_packing') = 'none');
SELECT pg_temp.run_stages(current_setting('t.w2'), 4);
SELECT pg_temp.ok('packs of a customer work order come in reserved', pg_temp.stock('02', 'before_packing') = '0/0/2');
SELECT pg_temp.be('a2');
SELECT pg_temp.ok('and cannot be blocked for someone else', pg_temp.error_of($q$SELECT sm_block('Kumar', pg_temp.line('02', 3, 3))$q$) LIKE 'Only 1 free now%');
SELECT pg_temp.be('d1');
SELECT mf_start_stage((SELECT id FROM mf_packs WHERE work_order_id = current_setting('t.w2')::uuid ORDER BY number LIMIT 1)) IS NOT NULL;
SELECT mf_finish_stage((SELECT id FROM mf_packs WHERE work_order_id = current_setting('t.w2')::uuid ORDER BY number LIMIT 1), NULL);
SELECT pg_temp.be('c1');
SELECT mf_cancel_work_order(current_setting('t.w2')::uuid, 'Customer gone');
SELECT pg_temp.ok('a cancelled customer work order frees its good batteries', pg_temp.stock('02', 'before_packing') = '1/0/0' AND pg_temp.stock('02', 'finished') = '2/1/0');
SELECT sm_mark_packed(ARRAY(SELECT id FROM sm_units WHERE stage = 'before_packing' AND mf_pack_id IS NOT NULL));
SELECT pg_temp.ok('which can then be packed by hand', pg_temp.stock('02', 'finished') = '3/1/0');

-- A failed ageing test
SELECT set_config('t.w3', mf_create_work_order('customer', 'Selvi EV', NULL, current_date + 5, NULL, '[{"pack_model_id":"40000000-0000-0000-0000-0000005a0002","quantity":1}]')::text, false) <> '';
SELECT pg_temp.be('d1');
SELECT pg_temp.run_stages(current_setting('t.w3'), 3);
SELECT mf_fail_ageing((SELECT id FROM mf_packs WHERE work_order_id = current_setting('t.w3')::uuid), '91 %') IS NOT NULL;
SELECT pg_temp.ok('a failed pack never enters', NOT EXISTS (SELECT 1 FROM sm_units u JOIN mf_packs p ON p.id = u.mf_pack_id WHERE p.work_order_id = current_setting('t.w3')::uuid));
SELECT pg_temp.run_stages(current_setting('t.w3'), 5);
SELECT pg_temp.ok('its replacement does, reserved', pg_temp.stock('02', 'finished') = '3/1/1');
SELECT pg_temp.be('c1');
SELECT sm_free_unit((SELECT id FROM sm_units WHERE reserved AND status = 'in_stock'), 'Customer changed the model');
SELECT pg_temp.ok('planner frees a reserved battery with a reason', pg_temp.stock('02', 'finished') = '4/1/0' AND EXISTS (SELECT 1 FROM sm_units WHERE freed_reason = 'Customer changed the model' AND freed_by = auth.uid()));

-- Release by hand; nobody
SELECT pg_temp.be('a1');
SELECT sm_release_block(current_setting('t.b3')::uuid);
SELECT pg_temp.ok('the salesperson releases the own block at once', pg_temp.stock('02', 'finished') = '5/0/0');
SELECT pg_temp.be('e1');
SELECT pg_temp.ok('a user without a role sees and does nothing', NOT EXISTS (SELECT 1 FROM sm_stock()) AND NOT EXISTS (SELECT 1 FROM sm_blocks) AND NOT EXISTS (SELECT 1 FROM sm_people())
  AND pg_temp.error_of($q$SELECT sm_block('Kumar', pg_temp.line('02', 1, 1))$q$) LIKE 'Only the sales team%');
RESET ROLE;
