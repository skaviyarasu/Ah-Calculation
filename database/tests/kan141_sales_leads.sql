-- KAN-141 / KAN-142 behaviour test: sales leads are private to the salesperson who added them; the admin sees all.
-- Run on a scratch database after all migrations:
--   (echo "BEGIN; SET LOCAL vs_test.scratch = 'yes';"; cat this file; echo ROLLBACK) | psql -At -q -v ON_ERROR_STOP=1   -> every line PASS
-- SCRATCH DATABASE ONLY: it inserts test users, packs and leads. Never run it on hosted Supabase.
DO $$ BEGIN IF current_setting('vs_test.scratch', true) IS DISTINCT FROM 'yes' THEN
  RAISE EXCEPTION 'Test for a scratch database only: not run, nothing was changed. Never run tests on hosted Supabase.';
END IF; END $$;
SET client_min_messages = warning;

CREATE FUNCTION pg_temp.ok(label text, cond boolean) RETURNS text LANGUAGE sql AS $$ SELECT CASE WHEN cond THEN 'PASS ' ELSE 'FAIL ' END || label $$;
-- Run a statement as a user; true when it is refused (an error), false when it ran.
CREATE FUNCTION pg_temp.refused(stmt text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE stmt;
  RETURN false;
EXCEPTION WHEN OTHERS THEN
  RETURN true;
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.ok(text, boolean), pg_temp.refused(text) TO authenticated;

-- Test data (as postgres, RLS bypassed)
INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-0000000141a1'),  -- admin
  ('00000000-0000-0000-0000-0000000141b1'),  -- sales: Anu
  ('00000000-0000-0000-0000-0000000141b2'),  -- sales: Bala
  ('00000000-0000-0000-0000-0000000141c1');  -- service advisor (no sales access)
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000141a1', 'admin'),
  ('00000000-0000-0000-0000-0000000141b1', 'sales'),
  ('00000000-0000-0000-0000-0000000141b2', 'sales'),
  ('00000000-0000-0000-0000-0000000141c1', 'service_advisor');
INSERT INTO sp_packs (id, chemistry, voltage_v, capacity_ah) VALUES
  ('14100000-0000-0000-0000-000000000001', 'LFP', 48, 30),
  ('14100000-0000-0000-0000-000000000002', 'NMC', 60, 24);

-- Supabase's default grants (the scratch database lacks them)
GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;

-- Anu adds two leads and picks models for one.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000141b1', false);
INSERT INTO sp_leads (id, name, phone, location) VALUES
  ('14100000-0000-0000-0000-0000000000a1', 'Sri Balaji EV', '9876543210', 'Madurai'),
  ('14100000-0000-0000-0000-0000000000a2', 'Kumar Motors', '+919812345678', 'Trichy');
INSERT INTO sp_lead_packs (lead_id, pack_id) VALUES
  ('14100000-0000-0000-0000-0000000000a1', '14100000-0000-0000-0000-000000000001'),
  ('14100000-0000-0000-0000-0000000000a1', '14100000-0000-0000-0000-000000000002');
SELECT pg_temp.ok('owner is the salesperson who added the lead',
  (SELECT count(*) FROM sp_leads WHERE owner_id = '00000000-0000-0000-0000-0000000141b1') = 2);
SELECT pg_temp.ok('Anu sees her leads and their models', (SELECT count(*) FROM sp_leads) = 2 AND (SELECT count(*) FROM sp_lead_packs) = 2);
SELECT pg_temp.ok('same phone twice in own leads refused',
  pg_temp.refused($q$INSERT INTO sp_leads (name, phone, location) VALUES ('Again', '9876543210', 'Salem')$q$));
SELECT pg_temp.ok('bad phone refused', pg_temp.refused($q$INSERT INTO sp_leads (name, phone, location) VALUES ('X', '98765-43210', 'Salem')$q$));
SELECT pg_temp.ok('empty name refused', pg_temp.refused($q$INSERT INTO sp_leads (name, phone, location) VALUES ('  ', '9000000001', 'Salem')$q$));
SELECT pg_temp.ok('cannot add a lead for another salesperson',
  pg_temp.refused($q$INSERT INTO sp_leads (owner_id, name, phone, location) VALUES ('00000000-0000-0000-0000-0000000141b2', 'Planted', '9000000002', 'Salem')$q$));
SELECT pg_temp.ok('cannot hand a lead to another salesperson',
  pg_temp.refused($q$UPDATE sp_leads SET owner_id = '00000000-0000-0000-0000-0000000141b2' WHERE id = '14100000-0000-0000-0000-0000000000a2'$q$));
UPDATE sp_leads SET location = 'Madurai East' WHERE id = '14100000-0000-0000-0000-0000000000a1';
SELECT pg_temp.ok('edit stamps updated_at', (SELECT updated_at >= created_at AND location = 'Madurai East' FROM sp_leads WHERE id = '14100000-0000-0000-0000-0000000000a1'));
RESET ROLE;

-- Bala: sees none of Anu's leads, cannot change or delete them, cannot add models to them.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000141b2', false);
SELECT pg_temp.ok('a salesperson gets no list of salespeople', (SELECT count(*) FROM sp_salespeople()) = 0);
SELECT pg_temp.ok('Bala sees no leads of Anu', (SELECT count(*) FROM sp_leads) = 0 AND (SELECT count(*) FROM sp_lead_packs) = 0);
UPDATE sp_leads SET name = 'Taken' WHERE id = '14100000-0000-0000-0000-0000000000a1';
DELETE FROM sp_leads WHERE id = '14100000-0000-0000-0000-0000000000a2';
DELETE FROM sp_lead_packs;
SELECT pg_temp.ok('Bala cannot add a model to Anu''s lead',
  pg_temp.refused($q$INSERT INTO sp_lead_packs (lead_id, pack_id) VALUES ('14100000-0000-0000-0000-0000000000a2', '14100000-0000-0000-0000-000000000001')$q$));
INSERT INTO sp_leads (id, name, phone, location) VALUES ('14100000-0000-0000-0000-0000000000b1', 'Sri Balaji EV', '9876543210', 'Madurai');
SELECT pg_temp.ok('Bala may keep the same customer as his own lead', (SELECT count(*) FROM sp_leads) = 1);
RESET ROLE;
SELECT pg_temp.ok('Bala''s update and deletes changed nothing of Anu',
  (SELECT name FROM sp_leads WHERE id = '14100000-0000-0000-0000-0000000000a1') = 'Sri Balaji EV'
  AND EXISTS (SELECT 1 FROM sp_leads WHERE id = '14100000-0000-0000-0000-0000000000a2')
  AND (SELECT count(*) FROM sp_lead_packs WHERE lead_id = '14100000-0000-0000-0000-0000000000a1') = 2);

-- No sales access: sees nothing, cannot add.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000141c1', false);
SELECT pg_temp.ok('no sales role: no leads', (SELECT count(*) FROM sp_leads) = 0);
SELECT pg_temp.ok('no sales role: cannot add a lead', pg_temp.refused($q$INSERT INTO sp_leads (name, phone, location) VALUES ('X', '9000000003', 'Salem')$q$));
RESET ROLE;

-- Admin: sees everyone's leads and can hand one to another salesperson.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000141a1', false);
SELECT pg_temp.ok('admin sees all leads and models', (SELECT count(*) FROM sp_leads) = 3 AND (SELECT count(*) FROM sp_lead_packs) = 2);
UPDATE sp_leads SET owner_id = '00000000-0000-0000-0000-0000000141b2' WHERE id = '14100000-0000-0000-0000-0000000000a2';
SELECT pg_temp.ok('admin can hand a lead over', (SELECT owner_id FROM sp_leads WHERE id = '14100000-0000-0000-0000-0000000000a2') = '00000000-0000-0000-0000-0000000141b2');
SELECT pg_temp.ok('the assignment is recorded (by the admin, when)',
  (SELECT assigned_by = '00000000-0000-0000-0000-0000000141a1' AND assigned_at IS NOT NULL FROM sp_leads WHERE id = '14100000-0000-0000-0000-0000000000a2')
  AND (SELECT assigned_by IS NULL FROM sp_leads WHERE id = '14100000-0000-0000-0000-0000000000a1'));
SELECT pg_temp.ok('admin cannot give a lead to someone without Sales access',
  pg_temp.refused($q$UPDATE sp_leads SET owner_id = '00000000-0000-0000-0000-0000000141c1' WHERE id = '14100000-0000-0000-0000-0000000000a2'$q$));
SELECT pg_temp.ok('admin lists the salespeople to assign to (admin, Anu, Bala)', (SELECT count(*) FROM sp_salespeople()) = 3
  AND NOT EXISTS (SELECT 1 FROM sp_salespeople() WHERE user_id = '00000000-0000-0000-0000-0000000141c1'));
RESET ROLE;

-- Packs in use cannot be deleted (hide them instead); deleting a lead removes its models.
SELECT pg_temp.ok('a pack chosen by a lead cannot be deleted', pg_temp.refused($q$DELETE FROM sp_packs WHERE id = '14100000-0000-0000-0000-000000000001'$q$));
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000141b1', false);
DELETE FROM sp_leads WHERE id = '14100000-0000-0000-0000-0000000000a1';
SELECT pg_temp.ok('Anu deletes her lead with its models; the handed-over lead is gone from her list',
  (SELECT count(*) FROM sp_leads) = 0 AND (SELECT count(*) FROM sp_lead_packs) = 0);
RESET ROLE;
SELECT pg_temp.ok('RLS on for both tables', (SELECT bool_and(relrowsecurity) FROM pg_class WHERE relname IN ('sp_leads', 'sp_lead_packs')));

-- KAN-142: company (optional), location required, optional map location.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000141b1', false);
INSERT INTO sp_leads (name, phone, location, company, latitude, longitude, map_link) VALUES
  ('Ravi', '9000000011', 'Madurai', 'Ravi EV Motors', 9.925201, 78.119775, 'https://maps.google.com/?q=9.925201,78.119775');
INSERT INTO sp_leads (name, phone, location) VALUES ('Siva', '9000000012', 'Salem');
SELECT pg_temp.ok('company and map location are optional', (SELECT count(*) FROM sp_leads WHERE phone IN ('9000000011', '9000000012')) = 2
  AND (SELECT company = 'Ravi EV Motors' AND latitude = 9.925201 FROM sp_leads WHERE phone = '9000000011'));
SELECT pg_temp.ok('location is required', pg_temp.refused($q$INSERT INTO sp_leads (name, phone) VALUES ('No place', '9000000013')$q$)
  AND pg_temp.refused($q$INSERT INTO sp_leads (name, phone, location) VALUES ('Blank place', '9000000014', '   ')$q$));
SELECT pg_temp.ok('latitude without longitude refused', pg_temp.refused($q$INSERT INTO sp_leads (name, phone, location, latitude) VALUES ('A', '9000000015', 'X', 9.9)$q$));
SELECT pg_temp.ok('latitude out of range refused', pg_temp.refused($q$INSERT INTO sp_leads (name, phone, location, latitude, longitude) VALUES ('A', '9000000016', 'X', 99, 78)$q$));
SELECT pg_temp.ok('map link must be a web link', pg_temp.refused($q$INSERT INTO sp_leads (name, phone, location, map_link) VALUES ('A', '9000000017', 'X', 'javascript:alert(1)')$q$));
SELECT pg_temp.ok('company longer than 120 refused', pg_temp.refused($q$INSERT INTO sp_leads (name, phone, location, company) VALUES ('A', '9000000018', 'X', repeat('c', 121))$q$));
RESET ROLE;
