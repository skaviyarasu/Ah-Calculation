-- KAN-123 behaviour test. Run on a scratch database after all migrations:
--   (echo "BEGIN; SET LOCAL vs_test.scratch = 'yes';"; cat this file; echo ROLLBACK) | psql -At -q -v ON_ERROR_STOP=1   -> every line PASS
-- SCRATCH DATABASE ONLY: it inserts test users, units and job cards. Never run it on hosted Supabase.
-- Refuse to run anywhere but a scratch database: the runner sets vs_test.scratch (see the line above).
DO $$ BEGIN IF current_setting('vs_test.scratch', true) IS DISTINCT FROM 'yes' THEN
  RAISE EXCEPTION 'Test for a scratch database only: not run, nothing was changed. Never run tests on hosted Supabase.';
END IF; END $$;
SET client_min_messages = warning;

-- Test data (as postgres, RLS bypassed)
INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-0000000000a1'),  -- advisor
  ('00000000-0000-0000-0000-0000000000b1'),  -- technician 1
  ('00000000-0000-0000-0000-0000000000b2');  -- technician 2
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'service_advisor'),
  ('00000000-0000-0000-0000-0000000000b1', 'service_technician'),
  ('00000000-0000-0000-0000-0000000000b2', 'service_technician');
INSERT INTO vs_service_types (id, code, name, needs_vehicle, needs_serial, spares_at_repair)
VALUES ('10000000-0000-0000-0000-000000000001', 'TES', 'Test electronics', false, true, true);
INSERT INTO vs_units (id, tag_no, kind) VALUES ('60000000-0000-0000-0000-000000000001', 'U-CHG-1', 'charger');
INSERT INTO vs_technicians (id, name, user_id) VALUES
  ('20000000-0000-0000-0000-000000000001', 'Tech One', '00000000-0000-0000-0000-0000000000b1'),
  ('20000000-0000-0000-0000-000000000002', 'Tech Two', '00000000-0000-0000-0000-0000000000b2');
INSERT INTO vs_technician_service_types (technician_id, service_type_id) VALUES
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001');
INSERT INTO vs_component_spares (id, service_type_id, unit_kind, description, part_no, unit_price, gst_pct) VALUES
  ('80000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'charger', 'MOSFET IRF3205', 'IRF3205', 100.00, 18),
  ('80000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'motor', 'Hall sensor', 'HS-1', 50.00, 18),
  ('80000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', NULL, 'Fuse 10 A', NULL, 20.00, 18);
INSERT INTO vs_job_cards (id, customer_name, service_type_id, unit_id, created_by, spares_limit) VALUES
  ('30000000-0000-0000-0000-000000000001', 'Customer One', '10000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 300.00);
INSERT INTO vs_job_card_problems (id, job_card_id, description, technician_id) VALUES
  ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'No output', '20000000-0000-0000-0000-000000000001'),
  ('40000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001', 'Fan noise', '20000000-0000-0000-0000-000000000002');

CREATE FUNCTION pg_temp.ok(label text, cond boolean) RETURNS text LANGUAGE sql AS $$ SELECT CASE WHEN cond THEN 'PASS ' ELSE 'FAIL ' END || label $$;

SELECT pg_temp.ok('new problem needs no spares check (in hand)', (SELECT spares_state FROM vs_job_card_problems WHERE id = '40000000-0000-0000-0000-000000000001') = 'in_hand');
SELECT pg_temp.ok('Spares limit reached reason seeded', EXISTS (SELECT 1 FROM vs_deviation_reasons WHERE name = 'Spares limit reached'));

-- Supabase's default grants (the scratch database lacks them)
GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;

-- Still in inspection: the technician cannot fit spares yet.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
DO $$ BEGIN
  PERFORM vs_add_my_spare('40000000-0000-0000-0000-000000000001', '80000000-0000-0000-0000-000000000001', 1);
  RAISE WARNING 'FAIL spare fitted before approval';
EXCEPTION WHEN raise_exception THEN
  RAISE WARNING 'PASS no spares before the work is approved (%)', SQLERRM;
END $$;
RESET ROLE;

-- The customer approved; the work is running.
SELECT set_config('vehicle_service.approval', 'on', true), set_config('vehicle_service.status_change', 'on', true);
UPDATE vs_job_card_problems SET approval = 'approved' WHERE job_card_id = '30000000-0000-0000-0000-000000000001';
UPDATE vs_job_cards SET phase = 'in_service' WHERE id = '30000000-0000-0000-0000-000000000001';
SELECT set_config('vehicle_service.approval', 'off', true), set_config('vehicle_service.status_change', 'off', true);

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
SELECT pg_temp.ok('tech reads the price list', (SELECT count(*) FROM vs_component_spares) = 3);
SELECT pg_temp.ok('tech fits a charger part (2 x 100 + 18% = 236)',
  (vs_add_my_spare('40000000-0000-0000-0000-000000000001', '80000000-0000-0000-0000-000000000001', 2) ->> 'added')::boolean);
SELECT pg_temp.ok('price and GST come from the list',
  (SELECT unit_price = 100 AND gst_pct = 18 AND quantity = 2 AND price_list_id = '80000000-0000-0000-0000-000000000001' FROM vs_job_card_spares WHERE problem_id = '40000000-0000-0000-0000-000000000001'));
SELECT pg_temp.ok('tech reads spares of own card', (SELECT count(*) FROM vs_job_card_spares) = 1);
DO $$ BEGIN
  PERFORM vs_add_my_spare('40000000-0000-0000-0000-000000000001', '80000000-0000-0000-0000-000000000002', 1);
  RAISE WARNING 'FAIL motor part fitted on a charger';
EXCEPTION WHEN raise_exception THEN
  RAISE WARNING 'PASS part of another component refused (%)', SQLERRM;
END $$;
DO $$ BEGIN
  PERFORM vs_add_my_spare('40000000-0000-0000-0000-000000000002', '80000000-0000-0000-0000-000000000003', 1);
  RAISE WARNING 'FAIL spare fitted on another technician''s problem';
EXCEPTION WHEN raise_exception THEN
  RAISE WARNING 'PASS not on another technician''s problem (%)', SQLERRM;
END $$;
-- 236 used of 300: a fuse (23.60) fits, two more MOSFETs (236) would cross the limit.
SELECT pg_temp.ok('all-component part fits under the limit',
  (vs_add_my_spare('40000000-0000-0000-0000-000000000001', '80000000-0000-0000-0000-000000000003', 1) ->> 'added')::boolean);
SELECT pg_temp.ok('over the limit: not added',
  NOT (vs_add_my_spare('40000000-0000-0000-0000-000000000001', '80000000-0000-0000-0000-000000000001', 2) ->> 'added')::boolean);
SELECT pg_temp.ok('over the limit again: still not added',
  NOT (vs_add_my_spare('40000000-0000-0000-0000-000000000001', '80000000-0000-0000-0000-000000000001', 1) ->> 'added')::boolean);
RESET ROLE;
SELECT pg_temp.ok('over the limit: one andon call for the advisor',
  (SELECT count(*) FROM vs_andon_calls a JOIN vs_deviation_reasons r ON r.id = a.reason_id
    WHERE a.job_card_id = '30000000-0000-0000-0000-000000000001' AND r.name = 'Spares limit reached' AND a.resolved_at IS NULL) = 1);
SELECT pg_temp.ok('spares total stays 259.60', (SELECT sum(round(amount * (1 + gst_pct / 100), 2)) FROM vs_job_card_spares) = 259.60);

-- The advisor raises the limit after calling the customer; the technician carries on.
UPDATE vs_job_cards SET spares_limit = 600 WHERE id = '30000000-0000-0000-0000-000000000001';
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
SELECT pg_temp.ok('higher limit: added',
  (vs_add_my_spare('40000000-0000-0000-0000-000000000001', '80000000-0000-0000-0000-000000000001', 2) ->> 'added')::boolean);
SELECT vs_remove_my_spare((SELECT id FROM vs_job_card_spares WHERE price_list_id = '80000000-0000-0000-0000-000000000003'));
SELECT pg_temp.ok('tech removes own fitted spare', (SELECT count(*) FROM vs_job_card_spares) = 2);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
DO $$ BEGIN
  PERFORM vs_remove_my_spare((SELECT id FROM vs_job_card_spares LIMIT 1));
  RAISE WARNING 'FAIL other technician removed a spare';
EXCEPTION WHEN raise_exception THEN
  RAISE WARNING 'PASS other technician cannot remove it';
END $$;
RESET ROLE;
SELECT pg_temp.ok('price-list spares are not quote deviations',
  NOT EXISTS (SELECT 1 FROM vs_job_card_deviation_candidates('30000000-0000-0000-0000-000000000001') WHERE kind = 'quote'));
