-- KAN-231 behaviour test: tactical production tracking. Work orders with a promised date, one pack per battery,
-- start / finish per stage, the pack moves stage by stage, a failed ageing pack goes to dismantling with a
-- replacement, the work order is done when every pack is packed; only the functions write.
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
GRANT EXECUTE ON FUNCTION pg_temp.ok(text, boolean), pg_temp.error_of(text) TO authenticated;

INSERT INTO role_catalog (role, label) VALUES ('t231_prod_mgr', 'Production Manager') ON CONFLICT DO NOTHING;
INSERT INTO role_permissions (role, permission, resource) VALUES ('t231_prod_mgr', 'admin_production', 'production');
INSERT INTO auth.users (id, raw_user_meta_data) VALUES
  ('00000000-0000-0000-0000-0000000231a1', '{"full_name": "Arun"}'),    -- production team
  ('00000000-0000-0000-0000-0000000231b1', '{"full_name": "Banu"}'),    -- production manager
  ('00000000-0000-0000-0000-0000000231c1', '{"full_name": "Chandru"}'); -- sales
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000231a1', 'production'),
  ('00000000-0000-0000-0000-0000000231b1', 't231_prod_mgr'),
  ('00000000-0000-0000-0000-0000000231c1', 'sales');
INSERT INTO sp_packs (id, chemistry, voltage_v, capacity_ah) VALUES
  ('40000000-0000-0000-0000-000000000231', 'LFP', 51.2, 100.0),
  ('40000000-0000-0000-0000-000000000232', 'NMC', 48.0, 30.0)
ON CONFLICT DO NOTHING;

GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
SET ROLE authenticated;

-- Seeded stages
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000231a1', false);
SELECT pg_temp.ok('five line stages in PR-MFG-01 order, dismantling off the line',
  (SELECT string_agg(code, ',' ORDER BY seq) FROM mf_stages WHERE on_line) = 'assembly,welding,bms,ageing,packing'
  AND (SELECT NOT on_line FROM mf_stages WHERE code = 'dismantling'));
SELECT pg_temp.ok('the production team cannot open a work order',
  pg_temp.error_of($q$SELECT mf_create_work_order('stock', NULL, NULL, current_date + 5, NULL, '[{"pack_model_id":"40000000-0000-0000-0000-000000000231","quantity":1}]')$q$) LIKE 'Only the production planner or production admin%');
SELECT pg_temp.ok('the team cannot change a stage budget',
  pg_temp.error_of($q$UPDATE mf_stages SET budget_minutes = 60 WHERE code = 'welding' RETURNING 1$q$) IS NULL
  AND (SELECT budget_minutes IS NULL FROM mf_stages WHERE code = 'welding'));

-- Banu (production manager) opens a customer work order: 2 LFP + 1 NMC
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000231b1', false);
SELECT pg_temp.ok('a customer work order needs the customer name',
  pg_temp.error_of($q$SELECT mf_create_work_order('customer', ' ', NULL, current_date + 5, NULL, '[{"pack_model_id":"40000000-0000-0000-0000-000000000231","quantity":1}]')$q$) LIKE '%customer_check%');
SELECT pg_temp.ok('the promised date cannot be in the past',
  pg_temp.error_of($q$SELECT mf_create_work_order('stock', NULL, NULL, current_date - 1, NULL, '[{"pack_model_id":"40000000-0000-0000-0000-000000000231","quantity":1}]')$q$) LIKE 'The promised date%');
SELECT pg_temp.ok('a work order needs a battery',
  pg_temp.error_of($q$SELECT mf_create_work_order('stock', NULL, NULL, current_date + 5, NULL, '[]')$q$) = 'Add at least one battery.');
SELECT pg_temp.ok('a battery must come from the pack list',
  pg_temp.error_of($q$SELECT mf_create_work_order('stock', NULL, NULL, current_date + 5, NULL, '[{"pack_model_id":"40000000-0000-0000-0000-000000000999","quantity":1}]')$q$) LIKE 'Choose each battery%');
SELECT mf_create_work_order('customer', ' Ravi Motors ', '98765 43210', current_date + 5, 'Two-wheeler fleet',
  '[{"pack_model_id":"40000000-0000-0000-0000-000000000231","quantity":2},{"pack_model_id":"40000000-0000-0000-0000-000000000232","quantity":1}]') IS NOT NULL;
SELECT pg_temp.ok('work order numbered WO-YYYY-0001, open, customer trimmed, phone digits, original promise kept',
  (SELECT number = 'WO-' || to_char(timezone('Asia/Kolkata', now()), 'YYYY') || '-0001' AND status = 'open' AND customer_name = 'Ravi Motors'
          AND customer_phone = '9876543210' AND original_promised_on = promised_on AND created_by = '00000000-0000-0000-0000-0000000231b1'
     FROM mf_work_orders));
SELECT pg_temp.ok('three packs numbered -01..-03 at assembly with kWh from V x Ah',
  (SELECT string_agg(right(p.number, 3) || ':' || s.code || ':' || p.kwh, ',' ORDER BY p.number) FROM mf_packs p JOIN mf_stages s ON s.id = p.stage_id)
  = '-01:assembly:5.120,-02:assembly:5.120,-03:assembly:1.440');
SELECT pg_temp.ok('lines copy the pack model', (SELECT count(*) = 2 AND sum(quantity) = 3 FROM mf_work_order_lines));

-- Sales cannot see production
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000231c1', false);
SELECT pg_temp.ok('sales sees no work orders or packs', NOT EXISTS (SELECT 1 FROM mf_work_orders) AND NOT EXISTS (SELECT 1 FROM mf_packs));
SELECT pg_temp.ok('sales cannot start a stage',
  pg_temp.error_of($q$SELECT mf_start_stage((SELECT id FROM mf_packs LIMIT 1))$q$) IS NOT NULL);

-- Arun works pack -01 through the line
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000231a1', false);
SELECT pg_temp.ok('the team sees the work order and packs', (SELECT count(*) = 3 FROM mf_packs) AND EXISTS (SELECT 1 FROM mf_work_orders));
SELECT pg_temp.ok('the team cannot insert a pack directly',
  pg_temp.error_of($q$INSERT INTO mf_packs (number, work_order_id, line_id, stage_id, kwh) SELECT 'X', work_order_id, line_id, stage_id, 1 FROM mf_packs LIMIT 1$q$) LIKE '%row-level security%');
SELECT pg_temp.ok('finish before start is refused',
  pg_temp.error_of($q$SELECT mf_finish_stage((SELECT id FROM mf_packs WHERE number LIKE '%-01'), NULL)$q$) = 'Start the stage first.');
SELECT mf_start_stage((SELECT id FROM mf_packs WHERE number LIKE '%-01')) IS NOT NULL;
SELECT pg_temp.ok('a pack cannot be started twice',
  pg_temp.error_of($q$SELECT mf_start_stage((SELECT id FROM mf_packs WHERE number LIKE '%-01'))$q$) LIKE 'This pack is already started%');
SELECT pg_temp.ok('the running stage log is at assembly, started by Arun',
  (SELECT s.code = 'assembly' AND l.started_by = '00000000-0000-0000-0000-0000000231a1' AND l.ended_at IS NULL
     FROM mf_stage_logs l JOIN mf_stages s ON s.id = l.stage_id));
SELECT mf_finish_stage((SELECT id FROM mf_packs WHERE number LIKE '%-01'), ' Balanced ');
SELECT pg_temp.ok('finish closes the log with the note and moves the pack to spot welding',
  (SELECT l.ended_by = '00000000-0000-0000-0000-0000000231a1' AND l.note = 'Balanced' FROM mf_stage_logs l)
  AND (SELECT s.code FROM mf_packs p JOIN mf_stages s ON s.id = p.stage_id WHERE p.number LIKE '%-01') = 'welding');
DO $$ BEGIN
  FOR i IN 1..3 LOOP  -- welding, bms, ageing
    PERFORM mf_start_stage((SELECT id FROM mf_packs WHERE number LIKE '%-01'));
    PERFORM mf_finish_stage((SELECT id FROM mf_packs WHERE number LIKE '%-01'), NULL);
  END LOOP;
END $$;
SELECT pg_temp.ok('after ageing the pack waits for packing (pack supermarket)',
  (SELECT s.code FROM mf_packs p JOIN mf_stages s ON s.id = p.stage_id WHERE p.number LIKE '%-01') = 'packing');
SELECT mf_start_stage((SELECT id FROM mf_packs WHERE number LIKE '%-01')) IS NOT NULL;
SELECT mf_finish_stage((SELECT id FROM mf_packs WHERE number LIKE '%-01'), NULL);
SELECT pg_temp.ok('after packing the pack is done with no stage, the work order still open',
  (SELECT status = 'done' AND stage_id IS NULL AND done_at IS NOT NULL FROM mf_packs WHERE number LIKE '%-01')
  AND (SELECT status = 'open' FROM mf_work_orders));
SELECT pg_temp.ok('five stage logs for the pack, one per stage',
  (SELECT count(DISTINCT stage_id) = 5 AND count(*) = 5 FROM mf_stage_logs WHERE pack_id = (SELECT id FROM mf_packs WHERE number LIKE '%-01')));
SELECT pg_temp.ok('a done pack cannot be started again',
  pg_temp.error_of($q$SELECT mf_start_stage((SELECT id FROM mf_packs WHERE number LIKE '%-01'))$q$) = 'This pack is no longer on the line.');

-- Pack -02 fails the ageing test
SELECT pg_temp.ok('a pack not in ageing cannot fail it',
  pg_temp.error_of($q$SELECT mf_fail_ageing((SELECT id FROM mf_packs WHERE number LIKE '%-02'), '90%')$q$) LIKE 'Only a pack in the ageing test%');
DO $$ BEGIN
  FOR i IN 1..3 LOOP  -- assembly, welding, bms
    PERFORM mf_start_stage((SELECT id FROM mf_packs WHERE number LIKE '%-02'));
    PERFORM mf_finish_stage((SELECT id FROM mf_packs WHERE number LIKE '%-02'), NULL);
  END LOOP;
  PERFORM mf_start_stage((SELECT id FROM mf_packs WHERE number LIKE '%-02'));
END $$;
SELECT pg_temp.ok('failing needs a reason',
  pg_temp.error_of($q$SELECT mf_fail_ageing((SELECT id FROM mf_packs WHERE number LIKE '%-02'), ' ')$q$) LIKE 'Say why%');
SELECT mf_fail_ageing((SELECT id FROM mf_packs WHERE number LIKE '%-02'), '92.5% of nominal Ah') IS NOT NULL;
SELECT pg_temp.ok('failed pack: ageing log closed with the reason, pack at dismantling',
  (SELECT p.status = 'dismantling' AND s.code = 'dismantling' AND p.failed_reason = '92.5% of nominal Ah'
     FROM mf_packs p JOIN mf_stages s ON s.id = p.stage_id WHERE p.number LIKE '%-02')
  AND (SELECT l.note = 'Failed: 92.5% of nominal Ah' AND l.ended_at IS NOT NULL FROM mf_stage_logs l JOIN mf_stages s ON s.id = l.stage_id
        WHERE s.code = 'ageing' AND l.pack_id = (SELECT id FROM mf_packs WHERE number LIKE '%-02')));
SELECT pg_temp.ok('replacement pack -04 at assembly, same line, links the failed pack',
  (SELECT s.code = 'assembly' AND n.line_id = o.line_id AND n.kwh = o.kwh AND n.replaces_pack_id = o.id
     FROM mf_packs n JOIN mf_packs o ON o.number LIKE '%-02' JOIN mf_stages s ON s.id = n.stage_id WHERE n.number LIKE '%-04'));
SELECT mf_start_stage((SELECT id FROM mf_packs WHERE number LIKE '%-02')) IS NOT NULL;
SELECT mf_finish_stage((SELECT id FROM mf_packs WHERE number LIKE '%-02'), 'Cells to grading');
SELECT pg_temp.ok('dismantling finished: pack dismantled, off the line',
  (SELECT status = 'dismantled' AND stage_id IS NULL FROM mf_packs WHERE number LIKE '%-02'));

-- Admin: change the promise, correct a time, budget
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000231b1', false);
SELECT mf_update_work_order((SELECT id FROM mf_work_orders), 'Ravi Motors', NULL, current_date + 7, NULL);
SELECT pg_temp.ok('promise moved, the original promise kept for on-time',
  (SELECT promised_on = current_date + 7 AND original_promised_on = current_date + 5 AND customer_phone IS NULL FROM mf_work_orders));
SELECT pg_temp.ok('a stage time cannot end in the future',
  pg_temp.error_of($q$SELECT mf_correct_log((SELECT id FROM mf_stage_logs WHERE note = 'Balanced'), now() - interval '2 hours', now() + interval '1 hour')$q$) LIKE 'Times cannot be in the future%');
SELECT mf_correct_log((SELECT id FROM mf_stage_logs WHERE note = 'Balanced'), now() - interval '3 hours', now() - interval '1 hour');
SELECT pg_temp.ok('the admin corrects a stage time',
  (SELECT ended_at - started_at = interval '2 hours' FROM mf_stage_logs WHERE note = 'Balanced'));
UPDATE mf_stages SET budget_minutes = 90, parallel = 1 WHERE code = 'welding';
SELECT pg_temp.ok('the admin sets a stage budget', (SELECT budget_minutes = 90 FROM mf_stages WHERE code = 'welding'));
SELECT pg_temp.ok('the team names list the people who worked', (SELECT string_agg(name, ',') FROM mf_team_names()) = 'Arun');

-- Work order done when -03 and the replacement -04 are packed
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000231a1', false);
DO $$ BEGIN
  FOR i IN 1..5 LOOP
    PERFORM mf_start_stage((SELECT id FROM mf_packs WHERE number LIKE '%-03'));
    PERFORM mf_finish_stage((SELECT id FROM mf_packs WHERE number LIKE '%-03'), NULL);
  END LOOP;
END $$;
SELECT pg_temp.ok('work order still open while the replacement is on the line', (SELECT status = 'open' FROM mf_work_orders));
DO $$ BEGIN
  FOR i IN 1..5 LOOP
    PERFORM mf_start_stage((SELECT id FROM mf_packs WHERE number LIKE '%-04'));
    PERFORM mf_finish_stage((SELECT id FROM mf_packs WHERE number LIKE '%-04'), NULL);
  END LOOP;
END $$;
SELECT pg_temp.ok('work order done when every pack on the line is packed', (SELECT status = 'done' AND done_at IS NOT NULL FROM mf_work_orders));

-- Cancel a second work order with a pack running
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000231b1', false);
SELECT mf_create_work_order('stock', NULL, NULL, current_date + 3, NULL, '[{"pack_model_id":"40000000-0000-0000-0000-000000000232","quantity":2}]') IS NOT NULL;
SELECT pg_temp.ok('second work order numbered 0002', EXISTS (SELECT 1 FROM mf_work_orders WHERE number LIKE '%-0002' AND kind = 'stock'));
SELECT mf_start_stage((SELECT id FROM mf_packs WHERE number LIKE '%-0002-01')) IS NOT NULL;
SELECT pg_temp.ok('cancel needs a reason',
  pg_temp.error_of($q$SELECT mf_cancel_work_order((SELECT id FROM mf_work_orders WHERE number LIKE '%-0002'), '')$q$) LIKE 'Say why%');
SELECT mf_cancel_work_order((SELECT id FROM mf_work_orders WHERE number LIKE '%-0002'), 'Stock not needed');
SELECT pg_temp.ok('cancelled: packs off the line, running stage closed',
  (SELECT status = 'cancelled' AND cancel_reason = 'Stock not needed' FROM mf_work_orders WHERE number LIKE '%-0002')
  AND (SELECT bool_and(status = 'cancelled' AND stage_id IS NULL) FROM mf_packs WHERE number LIKE '%-0002-%')
  AND NOT EXISTS (SELECT 1 FROM mf_stage_logs WHERE ended_at IS NULL));
SELECT pg_temp.ok('a done work order cannot be changed',
  pg_temp.error_of($q$SELECT mf_update_work_order((SELECT id FROM mf_work_orders WHERE number LIKE '%-0001'), 'X', NULL, current_date + 9, NULL)$q$) LIKE 'Only an open work order%');

-- Production reads the calendar and the pack list
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000231a1', false);
SELECT pg_temp.ok('the team reads the pack list', (SELECT count(*) >= 2 FROM sp_packs));
RESET ROLE;
SELECT pg_temp.ok('anon cannot run the production functions',
  NOT has_function_privilege('anon', 'mf_start_stage(uuid)', 'EXECUTE') AND NOT has_function_privilege('anon', 'mf_can(text)', 'EXECUTE'));
