-- KAN-127 behaviour test: field service visit (site, carry list, travel fee, pick-up, signatures).
-- Run on a scratch database after all migrations:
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
  ('00000000-0000-0000-0000-0000000000b1'),  -- field technician
  ('00000000-0000-0000-0000-0000000000b2');  -- another technician
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'service_advisor'),
  ('00000000-0000-0000-0000-0000000000b1', 'service_technician'),
  ('00000000-0000-0000-0000-0000000000b2', 'service_technician');
INSERT INTO vs_service_types (id, code, name, needs_vehicle, needs_serial, uses_visit_kinds) VALUES
  ('10000000-0000-0000-0000-000000000001', 'TVS', 'Test vehicle service', false, true, true);
INSERT INTO vs_units (id, tag_no, kind) VALUES ('60000000-0000-0000-0000-000000000001', 'U-1', 'other');
INSERT INTO vs_technicians (id, name, user_id) VALUES
  ('20000000-0000-0000-0000-000000000001', 'Field tech', '00000000-0000-0000-0000-0000000000b1'),
  ('20000000-0000-0000-0000-000000000002', 'Other tech', '00000000-0000-0000-0000-0000000000b2');
INSERT INTO vs_problem_types (id, service_type_id, name, labour_charge, is_package, is_field_fee) VALUES
  ('90000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'General service package', 999.00, true, false),
  ('90000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Field visit charge', 300.00, false, true);

CREATE FUNCTION pg_temp.ok(label text, cond boolean) RETURNS text LANGUAGE sql AS $$ SELECT CASE WHEN cond THEN 'PASS ' ELSE 'FAIL ' END || label $$;
CREATE FUNCTION pg_temp.fees(card text) RETURNS bigint LANGUAGE sql SECURITY DEFINER AS $$
  SELECT count(*) FROM vs_job_card_problems WHERE job_card_id = card::uuid AND problem_type_id = '90000000-0000-0000-0000-000000000002' $$;
CREATE FUNCTION pg_temp.card(card text) RETURNS vs_job_cards LANGUAGE sql SECURITY DEFINER AS $$
  SELECT * FROM vs_job_cards WHERE id = card::uuid $$;
CREATE FUNCTION pg_temp.as_user(u text) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', u, false) $$;

-- Set-up rules.
DO $$ BEGIN
  INSERT INTO vs_problem_types (service_type_id, name, is_field_fee) VALUES ('10000000-0000-0000-0000-000000000001', 'Second fee', true);
  RAISE WARNING 'FAIL two field fees for one service type';
EXCEPTION WHEN unique_violation THEN RAISE WARNING 'PASS one field visit charge per service type';
END $$;
DO $$ BEGIN
  INSERT INTO vs_problem_types (service_type_id, name, is_package, is_field_fee) VALUES ('10000000-0000-0000-0000-000000000001', 'Both', false, false);
  UPDATE vs_problem_types SET is_package = true, is_field_fee = true WHERE name = 'Both';
  RAISE WARNING 'FAIL a type both package and field fee';
EXCEPTION WHEN check_violation OR unique_violation THEN RAISE WARNING 'PASS package and field fee are different types';
END $$;
SELECT pg_temp.ok('migration: Vehicle service has a field visit charge type',
  EXISTS (SELECT 1 FROM vs_problem_types p JOIN vs_service_types t ON t.id = p.service_type_id WHERE t.code = 'VS' AND p.is_field_fee));

-- Supabase's default grants (the scratch database lacks them)
GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
SET ROLE authenticated;
SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');

-- New field service cards.
DO $$ BEGIN
  INSERT INTO vs_job_cards (customer_name, service_type_id, unit_id, visit_kind) VALUES ('C', '10000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', 'field');
  RAISE WARNING 'FAIL field card without a site address';
EXCEPTION WHEN raise_exception THEN RAISE WARNING 'PASS site address required (%)', SQLERRM;
END $$;
INSERT INTO vs_job_cards (id, customer_name, service_type_id, unit_id, visit_kind, site_address, site_contact, inspection_technician_id) VALUES
  ('30000000-0000-0000-0000-000000000001', 'Field', '10000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', 'field', '12 Main Road', 'Ravi 98400 00000', '20000000-0000-0000-0000-000000000001');
INSERT INTO vs_job_cards (id, customer_name, service_type_id, unit_id, visit_kind) VALUES
  ('30000000-0000-0000-0000-000000000002', 'Shop', '10000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', 'problem');
SELECT pg_temp.ok('field card: travel fee added once, first', pg_temp.fees('30000000-0000-0000-0000-000000000001') = 1
  AND (SELECT sort_order = 0 AND description = 'Field visit charge' FROM vs_job_card_problems WHERE job_card_id = '30000000-0000-0000-0000-000000000001'));
SELECT pg_temp.ok('shop card: no travel fee', pg_temp.fees('30000000-0000-0000-0000-000000000002') = 0);
DO $$ BEGIN
  UPDATE vs_job_cards SET site_address = NULL WHERE id = '30000000-0000-0000-0000-000000000001';
  RAISE WARNING 'FAIL site address removed from a field card';
EXCEPTION WHEN raise_exception THEN RAISE WARNING 'PASS a field card keeps its site address';
END $$;
UPDATE vs_job_cards SET site_contact = 'Ravi 98400 11111' WHERE id = '30000000-0000-0000-0000-000000000001';
SELECT pg_temp.ok('advisor edits the site contact', (pg_temp.card('30000000-0000-0000-0000-000000000001')).site_contact = 'Ravi 98400 11111');

-- Visit kind changes move the travel fee.
DO $$ BEGIN
  PERFORM vs_set_visit_kind('30000000-0000-0000-0000-000000000002', 'field');
  RAISE WARNING 'FAIL changed to field without a site address';
EXCEPTION WHEN raise_exception THEN RAISE WARNING 'PASS change to field needs the address (%)', SQLERRM;
END $$;
UPDATE vs_job_cards SET site_address = 'Farm gate' WHERE id = '30000000-0000-0000-0000-000000000002';
SELECT vs_set_visit_kind('30000000-0000-0000-0000-000000000002', 'field');
SELECT pg_temp.ok('to field: fee added', pg_temp.fees('30000000-0000-0000-0000-000000000002') = 1);
SELECT vs_set_visit_kind('30000000-0000-0000-0000-000000000002', 'general');
SELECT pg_temp.ok('to general: fee goes, package comes', pg_temp.fees('30000000-0000-0000-0000-000000000002') = 0
  AND (SELECT count(*) FROM vs_job_card_problems WHERE job_card_id = '30000000-0000-0000-0000-000000000002' AND problem_type_id = '90000000-0000-0000-0000-000000000001') = 1);

-- Carry list: the field technician.
SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
SELECT vs_add_carry_item('30000000-0000-0000-0000-000000000001', '  Multimeter ', 1) IS NOT NULL AS added \gset
SELECT vs_add_carry_item('30000000-0000-0000-0000-000000000001', 'Brake pads', 2) IS NOT NULL AS added2 \gset
SELECT pg_temp.ok('technician adds to the carry list (trimmed)',
  (SELECT string_agg(label || ' x' || quantity, ', ' ORDER BY created_at) FROM vs_job_card_carry_items WHERE job_card_id = '30000000-0000-0000-0000-000000000001') = 'Multimeter x1, Brake pads x2');
SELECT vs_set_carry_item_packed((SELECT id FROM vs_job_card_carry_items WHERE label = 'Multimeter'), true);
SELECT pg_temp.ok('ticked as packed, by whom', (SELECT packed_at IS NOT NULL AND packed_by = '00000000-0000-0000-0000-0000000000b1' FROM vs_job_card_carry_items WHERE label = 'Multimeter'));
SELECT vs_set_carry_item_packed((SELECT id FROM vs_job_card_carry_items WHERE label = 'Multimeter'), false);
SELECT pg_temp.ok('unticked', (SELECT packed_at IS NULL AND packed_by IS NULL FROM vs_job_card_carry_items WHERE label = 'Multimeter'));
SELECT vs_remove_carry_item((SELECT id FROM vs_job_card_carry_items WHERE label = 'Brake pads'));
SELECT pg_temp.ok('removed', (SELECT count(*) FROM vs_job_card_carry_items WHERE job_card_id = '30000000-0000-0000-0000-000000000001') = 1);
DO $$ BEGIN
  INSERT INTO vs_job_card_carry_items (job_card_id, label) VALUES ('30000000-0000-0000-0000-000000000001', 'Direct');
  RAISE WARNING 'FAIL carry item written directly';
EXCEPTION WHEN insufficient_privilege THEN RAISE WARNING 'PASS carry list only through the functions';
END $$;
SELECT pg_temp.ok('My work: site and carry list on the card',
  (SELECT b->'card'->>'site_address' = '12 Main Road' AND jsonb_array_length(b->'carryItems') = 1 AND b->'card'->>'customer_name' = ''
     FROM jsonb_array_elements(vs_my_board()) b WHERE b->'card'->>'id' = '30000000-0000-0000-0000-000000000001'));
DO $$ BEGIN
  PERFORM vs_add_carry_item('30000000-0000-0000-0000-000000000002', 'Jack', 1);
  RAISE WARNING 'FAIL carry list on a card that is not mine';
EXCEPTION WHEN raise_exception THEN RAISE WARNING 'PASS only my field visits (%)', SQLERRM;
END $$;
SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
DO $$ BEGIN
  PERFORM vs_add_carry_item('30000000-0000-0000-0000-000000000001', 'Jack', 1);
  RAISE WARNING 'FAIL another technician changed the carry list';
EXCEPTION WHEN raise_exception THEN RAISE WARNING 'PASS another technician refused';
END $$;
SELECT pg_temp.ok('another technician cannot read the carry list', (SELECT count(*) FROM vs_job_card_carry_items) = 0);
SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
SELECT vs_add_carry_item('30000000-0000-0000-0000-000000000001', 'Spare tyre', 1) IS NOT NULL AS added3 \gset
SELECT pg_temp.ok('advisor adds too and reads the list', (SELECT count(*) FROM vs_job_card_carry_items WHERE job_card_id = '30000000-0000-0000-0000-000000000001') = 2);

-- Pick-up.
DO $$ BEGIN
  UPDATE vs_job_cards SET picked_up_at = now(), pick_up_reason = 'x' WHERE id = '30000000-0000-0000-0000-000000000001';
  RAISE WARNING 'FAIL pick-up by a plain update';
EXCEPTION WHEN raise_exception THEN RAISE WARNING 'PASS pick-up only with vs_pick_up_vehicle (%)', SQLERRM;
END $$;
SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
DO $$ BEGIN
  PERFORM vs_pick_up_vehicle('30000000-0000-0000-0000-000000000001', ' ', NULL, NULL);
  RAISE WARNING 'FAIL pick-up without a reason';
EXCEPTION WHEN raise_exception THEN RAISE WARNING 'PASS reason required (%)', SQLERRM;
END $$;
DO $$ BEGIN
  PERFORM vs_pick_up_vehicle('30000000-0000-0000-0000-000000000001', 'Motor needs the shop', NULL, 'data:image/png;base64,AAAA');
  RAISE WARNING 'FAIL signature without a name';
EXCEPTION WHEN raise_exception THEN RAISE WARNING 'PASS a signature needs the signer''s name';
END $$;
DO $$ BEGIN
  PERFORM vs_pick_up_vehicle('30000000-0000-0000-0000-000000000001', 'Motor needs the shop', 'Ravi', 'not an image');
  RAISE WARNING 'FAIL a non-image signature';
EXCEPTION WHEN check_violation THEN RAISE WARNING 'PASS signature must be a PNG';
END $$;
SELECT vs_pick_up_vehicle('30000000-0000-0000-0000-000000000001', ' Motor needs the shop ', 'Ravi', 'data:image/png;base64,iVBORw0KGgo=');
SELECT pg_temp.ok('picked up: when, who, why',
  (SELECT picked_up_at IS NOT NULL AND picked_up_by = '00000000-0000-0000-0000-0000000000b1' AND pick_up_reason = 'Motor needs the shop'
     FROM pg_temp.card('30000000-0000-0000-0000-000000000001')));
SELECT pg_temp.ok('customer signature kept, technician can read it',
  (SELECT signer_name = 'Ravi' AND purpose = 'pick_up' AND recorded_by = '00000000-0000-0000-0000-0000000000b1' FROM vs_signatures WHERE job_card_id = '30000000-0000-0000-0000-000000000001'));
DO $$ BEGIN
  UPDATE vs_signatures SET signer_name = 'Someone' WHERE job_card_id = '30000000-0000-0000-0000-000000000001';
  IF FOUND THEN RAISE WARNING 'FAIL signature changed'; ELSE RAISE WARNING 'PASS signatures are never changed'; END IF;
EXCEPTION WHEN insufficient_privilege THEN RAISE WARNING 'PASS signatures are never changed';
END $$;
DO $$ BEGIN
  PERFORM vs_pick_up_vehicle('30000000-0000-0000-0000-000000000001', 'Again', NULL, NULL);
  RAISE WARNING 'FAIL picked up twice';
EXCEPTION WHEN raise_exception THEN RAISE WARNING 'PASS picked up once';
END $$;
DO $$ BEGIN
  PERFORM vs_add_carry_item('30000000-0000-0000-0000-000000000001', 'Late', 1);
  RAISE WARNING 'FAIL carry list changed after pick-up';
EXCEPTION WHEN raise_exception THEN RAISE WARNING 'PASS carry list closed after pick-up';
END $$;
SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
DO $$ BEGIN
  PERFORM vs_set_visit_kind('30000000-0000-0000-0000-000000000001', 'problem');
  RAISE WARNING 'FAIL picked-up card left field service';
EXCEPTION WHEN raise_exception THEN RAISE WARNING 'PASS a picked-up vehicle stays a field visit';
END $$;
DO $$ BEGIN
  PERFORM vs_pick_up_vehicle('30000000-0000-0000-0000-000000000002', 'Not field', NULL, NULL);
  RAISE WARNING 'FAIL pick-up of a shop card';
EXCEPTION WHEN raise_exception THEN RAISE WARNING 'PASS pick-up only on field service cards';
END $$;

-- The travel fee is never a comeback.
RESET ROLE;
SELECT set_config('vehicle_service.approval', 'on', false);
UPDATE vs_job_card_problems SET approval = 'approved' WHERE job_card_id = '30000000-0000-0000-0000-000000000001';
SELECT set_config('vehicle_service.status_change', 'on', false);
UPDATE vs_job_cards SET status = 'completed', delivered_at = now() - interval '2 days' WHERE id = '30000000-0000-0000-0000-000000000001';
SELECT set_config('vehicle_service.status_change', 'off', false);
SET ROLE authenticated;
INSERT INTO vs_job_cards (id, customer_name, service_type_id, unit_id, visit_kind, site_address) VALUES
  ('30000000-0000-0000-0000-000000000003', 'Field again', '10000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', 'field', '12 Main Road');
SELECT pg_temp.ok('repeat field visit: fee is not a comeback',
  (SELECT comeback_state IS NULL FROM vs_job_card_problems WHERE job_card_id = '30000000-0000-0000-0000-000000000003' AND problem_type_id = '90000000-0000-0000-0000-000000000002'));
