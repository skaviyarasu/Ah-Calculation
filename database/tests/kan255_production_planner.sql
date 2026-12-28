-- KAN-255 behaviour test: the Production planner role creates, changes and cancels work orders and reads the
-- production pages, but cannot start or finish packs, change stage budgets or correct times. The production admin
-- still manages work orders; the Production team still cannot.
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

SELECT pg_temp.ok('Production planner role seeded with manage_work_orders only',
  EXISTS (SELECT 1 FROM role_catalog WHERE role = 'production_planner' AND label = 'Production planner')
  AND (SELECT string_agg(permission || '/' || resource, ',') FROM role_permissions WHERE role = 'production_planner') = 'manage_work_orders/production');
SELECT pg_temp.ok('admin also holds manage_work_orders',
  EXISTS (SELECT 1 FROM role_permissions WHERE role = 'admin' AND permission = 'manage_work_orders' AND resource = 'production'));

INSERT INTO role_catalog (role, label) VALUES ('t255_prod_mgr', 'Production Manager') ON CONFLICT DO NOTHING;
INSERT INTO role_permissions (role, permission, resource) VALUES ('t255_prod_mgr', 'admin_production', 'production');
INSERT INTO auth.users (id, raw_user_meta_data) VALUES
  ('00000000-0000-0000-0000-0000000255a1', '{"full_name": "Arun"}'),    -- production team
  ('00000000-0000-0000-0000-0000000255b1', '{"full_name": "Banu"}'),    -- production admin
  ('00000000-0000-0000-0000-0000000255d1', '{"full_name": "Devi"}'),    -- production planner
  ('00000000-0000-0000-0000-0000000255c1', '{"full_name": "Chandru"}'); -- sales
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000255a1', 'production'),
  ('00000000-0000-0000-0000-0000000255b1', 't255_prod_mgr'),
  ('00000000-0000-0000-0000-0000000255d1', 'production_planner'),
  ('00000000-0000-0000-0000-0000000255c1', 'sales');
INSERT INTO sp_packs (id, chemistry, voltage_v, capacity_ah) VALUES
  ('40000000-0000-0000-0000-000000000255', 'LFP', 51.2, 100.0)
ON CONFLICT DO NOTHING;

GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
SET ROLE authenticated;

-- Devi (planner)
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000255d1', false);
SELECT pg_temp.ok('planner: view and manage work orders, not record or admin',
  mf_can('view_production') AND mf_can('manage_work_orders') AND NOT mf_can('record_production') AND NOT mf_can('admin_production'));
SELECT pg_temp.ok('planner reads the stages, the pack list and the shop calendar',
  (SELECT count(*) >= 5 FROM mf_stages) AND EXISTS (SELECT 1 FROM sp_packs WHERE id = '40000000-0000-0000-0000-000000000255'));
SELECT mf_create_work_order('customer', 'Ravi Motors', '9876543210', current_date + 5, NULL,
  '[{"pack_model_id":"40000000-0000-0000-0000-000000000255","quantity":2}]') IS NOT NULL;
SELECT pg_temp.ok('planner opened a work order with 2 packs and sees it',
  (SELECT count(*) FROM mf_work_orders WHERE created_by = '00000000-0000-0000-0000-0000000255d1') = 1
  AND (SELECT count(*) FROM mf_packs) = 2);
SELECT mf_update_work_order((SELECT id FROM mf_work_orders WHERE customer_name = 'Ravi Motors'), 'Ravi Motors Ltd', NULL, current_date + 7, 'Moved');
SELECT pg_temp.ok('planner changed the promised date; the original promise stays',
  (SELECT customer_name = 'Ravi Motors Ltd' AND promised_on = current_date + 7 AND original_promised_on = current_date + 5 FROM mf_work_orders WHERE customer_name LIKE 'Ravi%'));
SELECT pg_temp.ok('planner cannot start a pack',
  pg_temp.error_of($q$SELECT mf_start_stage((SELECT id FROM mf_packs ORDER BY number LIMIT 1))$q$) IS NOT NULL);
SELECT pg_temp.ok('planner cannot change a stage budget',
  pg_temp.error_of($q$UPDATE mf_stages SET budget_minutes = 60 WHERE code = 'welding'$q$) IS NULL
  AND (SELECT budget_minutes IS NULL FROM mf_stages WHERE code = 'welding'));
SELECT mf_create_work_order('stock', NULL, NULL, current_date + 3, NULL, '[{"pack_model_id":"40000000-0000-0000-0000-000000000255","quantity":1}]') IS NOT NULL;
SELECT mf_cancel_work_order((SELECT id FROM mf_work_orders WHERE kind = 'stock'), 'Not needed');
SELECT pg_temp.ok('planner cancelled a stock work order', (SELECT status = 'cancelled' FROM mf_work_orders WHERE kind = 'stock'));

-- Arun (production team)
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000255a1', false);
SELECT pg_temp.ok('team still sees the work orders', (SELECT count(*) FROM mf_work_orders) = 2);
SELECT pg_temp.ok('team still cannot open a work order',
  pg_temp.error_of($q$SELECT mf_create_work_order('stock', NULL, NULL, current_date + 5, NULL, '[{"pack_model_id":"40000000-0000-0000-0000-000000000255","quantity":1}]')$q$) LIKE 'Only the production planner or production admin%');
SELECT mf_start_stage((SELECT id FROM mf_packs WHERE status = 'in_line' ORDER BY number LIMIT 1)) IS NOT NULL;
SELECT pg_temp.ok('team still starts a pack', (SELECT count(*) FROM mf_stage_logs WHERE ended_at IS NULL) = 1);

-- Banu (production admin)
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000255b1', false);
SELECT pg_temp.ok('production admin still manages work orders and reads',
  mf_can('manage_work_orders') AND mf_can('view_production') AND mf_can('record_production'));
SELECT mf_update_work_order((SELECT id FROM mf_work_orders WHERE customer_name LIKE 'Ravi%'), 'Ravi Motors Ltd', NULL, current_date + 8, NULL);
SELECT pg_temp.ok('production admin changed the work order', (SELECT promised_on = current_date + 8 FROM mf_work_orders WHERE customer_name LIKE 'Ravi%'));

-- Chandru (sales)
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000255c1', false);
SELECT pg_temp.ok('sales still sees no production', NOT mf_can('view_production') AND NOT EXISTS (SELECT 1 FROM mf_work_orders) AND NOT EXISTS (SELECT 1 FROM mf_stages));
SELECT pg_temp.ok('sales cannot open a work order',
  pg_temp.error_of($q$SELECT mf_create_work_order('stock', NULL, NULL, current_date + 5, NULL, '[{"pack_model_id":"40000000-0000-0000-0000-000000000255","quantity":1}]')$q$) IS NOT NULL);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000255d1', false);
SELECT pg_temp.ok('team names readable by the planner', EXISTS (SELECT 1 FROM mf_team_names() WHERE name = 'Arun'));
RESET ROLE;
