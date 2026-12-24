-- KAN-226 behaviour test: expo leads (Marketing). A member records and sees only their own leads; the marketing
-- admin (admin_marketing) and the Administrator see and change everyone's; others see nothing.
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

-- seeded by the migration
SELECT pg_temp.ok('Marketing role exists with record_expo_leads',
  EXISTS (SELECT 1 FROM role_catalog WHERE role = 'marketing')
  AND EXISTS (SELECT 1 FROM role_permissions WHERE role = 'marketing' AND permission = 'record_expo_leads' AND resource = 'marketing')
  AND NOT EXISTS (SELECT 1 FROM role_permissions WHERE role = 'marketing' AND permission = 'admin_marketing'));
SELECT pg_temp.ok('admin role lists record_expo_leads and admin_marketing',
  (SELECT count(*) FROM role_permissions WHERE role = 'admin' AND resource = 'marketing' AND permission IN ('record_expo_leads', 'admin_marketing')) = 2);

INSERT INTO role_catalog (role, label) VALUES ('t226_mk_mgr', 'Marketing Manager') ON CONFLICT DO NOTHING;
INSERT INTO role_permissions (role, permission, resource) VALUES ('t226_mk_mgr', 'admin_marketing', 'marketing');
INSERT INTO auth.users (id, raw_user_meta_data) VALUES
  ('00000000-0000-0000-0000-0000000226a1', '{"full_name": "Admin"}'),
  ('00000000-0000-0000-0000-0000000226b1', '{"full_name": "Anu"}'),     -- marketing
  ('00000000-0000-0000-0000-0000000226b2', '{"full_name": "Bala"}'),    -- marketing
  ('00000000-0000-0000-0000-0000000226c1', '{"full_name": "Chitra"}'),  -- marketing manager (admin_marketing only)
  ('00000000-0000-0000-0000-0000000226d1', '{"full_name": "Dinesh"}');  -- sales, not marketing
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000226a1', 'admin'),
  ('00000000-0000-0000-0000-0000000226b1', 'marketing'),
  ('00000000-0000-0000-0000-0000000226b2', 'marketing'),
  ('00000000-0000-0000-0000-0000000226c1', 't226_mk_mgr'),
  ('00000000-0000-0000-0000-0000000226d1', 'sales');

GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
SET ROLE authenticated;

-- Anu records two leads
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000226b1', false);
SELECT pg_temp.ok('member may record', mk_can('record_expo_leads') AND NOT mk_can('admin_marketing'));
INSERT INTO mk_expo_leads (id, event_name, name, mobile, segment, follow_up_on, follow_up_how, notes) VALUES
  ('20000000-0000-0000-0000-000000000226', 'EV Expo Chennai', 'Ravi', '9876543210', 'ev_owner', '2026-12-27', 'call', 'Wants 60V battery'),
  ('20000000-0000-0000-0000-000000000227', 'EV Expo Chennai', 'Meena', '9876500000', 'architect', NULL, NULL, NULL);
SELECT pg_temp.ok('owner, brand and selling entity filled in',
  (SELECT bool_and(owner_id = '00000000-0000-0000-0000-0000000226b1' AND brand = 'Genie' AND selling_entity = 'Duriyam') FROM mk_expo_leads));
SELECT pg_temp.ok('same mobile twice for one member refused',
  pg_temp.error_of($q$INSERT INTO mk_expo_leads (event_name, name, mobile, segment) VALUES ('EV Expo Chennai', 'Ravi again', '9876543210', 'ev_buyer')$q$) LIKE '%mk_expo_leads_owner_id_mobile_key%');
SELECT pg_temp.ok('unknown segment refused',
  pg_temp.error_of($q$INSERT INTO mk_expo_leads (event_name, name, mobile, segment) VALUES ('X', 'Y', '9000000001', 'dealer')$q$) LIKE '%segment_check%');
SELECT pg_temp.ok('follow-up date without how refused',
  pg_temp.error_of($q$INSERT INTO mk_expo_leads (event_name, name, mobile, segment, follow_up_on) VALUES ('X', 'Y', '9000000002', 'ev_buyer', '2026-12-30')$q$) LIKE '%follow_up_check%');
SELECT pg_temp.ok('bad mobile refused',
  pg_temp.error_of($q$INSERT INTO mk_expo_leads (event_name, name, mobile, segment) VALUES ('X', 'Y', '98765-43210', 'ev_buyer')$q$) LIKE '%mobile_check%');
SELECT pg_temp.ok('recording for someone else refused',
  pg_temp.error_of($q$INSERT INTO mk_expo_leads (owner_id, event_name, name, mobile, segment) VALUES ('00000000-0000-0000-0000-0000000226b2', 'X', 'Y', '9000000003', 'ev_buyer')$q$) IS NOT NULL);
UPDATE mk_expo_leads SET notes = 'Wants 60V 40Ah' WHERE id = '20000000-0000-0000-0000-000000000226';
SELECT pg_temp.ok('own lead changed, updated_at moves, created_at kept',
  (SELECT notes = 'Wants 60V 40Ah' AND updated_at >= created_at FROM mk_expo_leads WHERE id = '20000000-0000-0000-0000-000000000226'));
SELECT pg_temp.ok('member gets the team names (KAN-227: members, for the history)', EXISTS (SELECT 1 FROM mk_team_names() WHERE name = 'Anu'));

-- Bala sees none of Anu's leads, may record the same mobile himself
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000226b2', false);
SELECT pg_temp.ok('other member sees no leads', (SELECT count(*) FROM mk_expo_leads) = 0);
UPDATE mk_expo_leads SET notes = 'x';
DELETE FROM mk_expo_leads;
INSERT INTO mk_expo_leads (event_name, name, mobile, segment) VALUES ('EV Expo Chennai', 'Ravi', '9876543210', 'ev_owner');
SELECT pg_temp.ok('other member may record the same mobile', (SELECT count(*) FROM mk_expo_leads) = 1);

-- Sales (no marketing right) sees nothing and cannot record
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000226d1', false);
SELECT pg_temp.ok('sales person cannot record', NOT mk_can('record_expo_leads'));
SELECT pg_temp.ok('sales person sees no expo leads', (SELECT count(*) FROM mk_expo_leads) = 0);
SELECT pg_temp.ok('sales person insert refused',
  pg_temp.error_of($q$INSERT INTO mk_expo_leads (event_name, name, mobile, segment) VALUES ('X', 'Y', '9000000004', 'ev_buyer')$q$) IS NOT NULL);

-- Marketing manager (admin_marketing only) sees and changes all, records too, gets names
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000226c1', false);
SELECT pg_temp.ok('marketing admin may record (admin right opens the module)', mk_can('record_expo_leads') AND mk_can('admin_marketing'));
SELECT pg_temp.ok('marketing admin sees all 3 leads', (SELECT count(*) FROM mk_expo_leads) = 3);
SELECT pg_temp.ok('marketing admin gets the names of Anu and Bala, Dinesh (sales) not a member', (SELECT bool_and(name IN ('Admin', 'Anu', 'Bala', 'Chitra') = is_member) FROM mk_team_names()) AND (SELECT count(*) FROM mk_team_names() WHERE name IN ('Anu', 'Bala')) = 2);
UPDATE mk_expo_leads SET follow_up_on = '2026-12-28', follow_up_how = 'visit' WHERE id = '20000000-0000-0000-0000-000000000227';
SELECT pg_temp.ok('marketing admin changed a member''s lead', (SELECT follow_up_how FROM mk_expo_leads WHERE id = '20000000-0000-0000-0000-000000000227') = 'visit');
SELECT pg_temp.ok('lead cannot go to someone outside marketing (KAN-227: admin may assign to members)',
  pg_temp.error_of($q$UPDATE mk_expo_leads SET owner_id = '00000000-0000-0000-0000-0000000226d1' WHERE id = '20000000-0000-0000-0000-000000000227'$q$) LIKE '%only go to a marketing member%');

-- Anu removes her own lead
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000226b1', false);
DELETE FROM mk_expo_leads WHERE id = '20000000-0000-0000-0000-000000000227';
SELECT pg_temp.ok('member removed own lead, other members'' leads untouched', (SELECT count(*) FROM mk_expo_leads) = 1);

-- Administrator sees all
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000226a1', false);
SELECT pg_temp.ok('administrator sees all remaining leads', (SELECT count(*) FROM mk_expo_leads) = 2);

-- Not signed in
SELECT set_config('request.jwt.claim.sub', '', false);
SELECT pg_temp.ok('not signed in sees nothing', (SELECT count(*) FROM mk_expo_leads) = 0);
RESET ROLE;
