-- KAN-257 behaviour test: the owner of an expo lead gives it to another marketing member with mk_give_expo_leads;
-- a plain UPDATE of the owner is still refused, others' leads and leads handed to Sales cannot be given.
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

INSERT INTO role_catalog (role, label) VALUES ('t257_mk_mgr', 'Marketing Manager') ON CONFLICT DO NOTHING;
INSERT INTO role_permissions (role, permission, resource) VALUES ('t257_mk_mgr', 'admin_marketing', 'marketing');
INSERT INTO auth.users (id, raw_user_meta_data) VALUES
  ('00000000-0000-0000-0000-0000000257a1', '{"full_name": "Anu"}'),     -- marketing
  ('00000000-0000-0000-0000-0000000257b1', '{"full_name": "Bala"}'),    -- marketing
  ('00000000-0000-0000-0000-0000000257c1', '{"full_name": "Chitra"}'),  -- marketing manager
  ('00000000-0000-0000-0000-0000000257d1', '{"full_name": "Dinesh"}');  -- sales
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000257a1', 'marketing'),
  ('00000000-0000-0000-0000-0000000257b1', 'marketing'),
  ('00000000-0000-0000-0000-0000000257c1', 't257_mk_mgr'),
  ('00000000-0000-0000-0000-0000000257d1', 'sales');
INSERT INTO mk_expo_leads (id, owner_id, event_name, name, mobile, segment) VALUES
  ('30000000-0000-0000-0000-000000000257', '00000000-0000-0000-0000-0000000257a1', 'EV Expo', 'Ravi',  '9876543201', 'ev_owner'),
  ('30000000-0000-0000-0000-000000000258', '00000000-0000-0000-0000-0000000257a1', 'EV Expo', 'Meena', '9876543202', 'architect'),
  ('30000000-0000-0000-0000-000000000259', '00000000-0000-0000-0000-0000000257b1', 'EV Expo', 'Kumar', '9876543203', 'electrician'),
  ('30000000-0000-0000-0000-000000000260', '00000000-0000-0000-0000-0000000257a1', 'EV Expo', 'Sara',  '9876543204', 'solar');
UPDATE mk_expo_leads SET handed_over_at = timezone('utc'::text, now()) WHERE id = '30000000-0000-0000-0000-000000000260';

GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
SET ROLE authenticated;

-- Anu (owner)
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000257a1', false);
SELECT pg_temp.ok('a plain update of the owner is still refused',
  pg_temp.error_of($q$UPDATE mk_expo_leads SET owner_id = '00000000-0000-0000-0000-0000000257b1' WHERE id = '30000000-0000-0000-0000-000000000257'$q$) LIKE '%stays with its owner%');
SELECT pg_temp.ok('setting the flag by hand does not help (row rule keeps it with the owner)',
  pg_temp.error_of($q$SELECT set_config('mk.giving', 'on', true); UPDATE mk_expo_leads SET owner_id = '00000000-0000-0000-0000-0000000257b1' WHERE id = '30000000-0000-0000-0000-000000000257'$q$) IS NOT NULL
  AND (SELECT owner_id = '00000000-0000-0000-0000-0000000257a1' FROM mk_expo_leads WHERE id = '30000000-0000-0000-0000-000000000257'));
SELECT set_config('mk.giving', 'off', false);
SELECT pg_temp.ok('cannot give to someone outside marketing',
  pg_temp.error_of($q$SELECT mk_give_expo_leads(ARRAY['30000000-0000-0000-0000-000000000257']::uuid[], '00000000-0000-0000-0000-0000000257d1')$q$) LIKE '%only go to a marketing member%');
SELECT pg_temp.ok('cannot give another member''s lead',
  pg_temp.error_of($q$SELECT mk_give_expo_leads(ARRAY['30000000-0000-0000-0000-000000000259']::uuid[], '00000000-0000-0000-0000-0000000257c1')$q$) = 'You can give only your own leads.');
SELECT pg_temp.ok('cannot give a lead handed to Sales',
  pg_temp.error_of($q$SELECT mk_give_expo_leads(ARRAY['30000000-0000-0000-0000-000000000260']::uuid[], '00000000-0000-0000-0000-0000000257b1')$q$) LIKE 'A lead handed to Sales%');
SELECT pg_temp.ok('Anu gives two own leads to Bala',
  mk_give_expo_leads(ARRAY['30000000-0000-0000-0000-000000000257', '30000000-0000-0000-0000-000000000258']::uuid[], '00000000-0000-0000-0000-0000000257b1') = 2);
SELECT pg_temp.ok('the leads left Anu''s list', NOT EXISTS (SELECT 1 FROM mk_expo_leads WHERE id IN ('30000000-0000-0000-0000-000000000257', '30000000-0000-0000-0000-000000000258')));
SELECT pg_temp.ok('the flag is off again after the function', current_setting('mk.giving', true) = 'off');

-- Bala (receiver)
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000257b1', false);
SELECT pg_temp.ok('Bala owns them, stamped given by Anu',
  (SELECT count(*) = 2 AND bool_and(assigned_by = '00000000-0000-0000-0000-0000000257a1' AND assigned_at IS NOT NULL)
     FROM mk_expo_leads WHERE id IN ('30000000-0000-0000-0000-000000000257', '30000000-0000-0000-0000-000000000258') AND owner_id = '00000000-0000-0000-0000-0000000257b1'));
SELECT pg_temp.ok('giving to yourself moves nothing', mk_give_expo_leads(ARRAY['30000000-0000-0000-0000-000000000257']::uuid[], '00000000-0000-0000-0000-0000000257b1') = 0);

-- Chitra (marketing admin) moves anyone's lead with the same function
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000257c1', false);
SELECT pg_temp.ok('marketing admin gives Bala''s lead to Anu',
  mk_give_expo_leads(ARRAY['30000000-0000-0000-0000-000000000259']::uuid[], '00000000-0000-0000-0000-0000000257a1') = 1);
SELECT pg_temp.ok('stamped given by the marketing admin',
  (SELECT owner_id = '00000000-0000-0000-0000-0000000257a1' AND assigned_by = '00000000-0000-0000-0000-0000000257c1' FROM mk_expo_leads WHERE id = '30000000-0000-0000-0000-000000000259'));

-- Dinesh (sales)
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000257d1', false);
SELECT pg_temp.ok('sales cannot give expo leads',
  pg_temp.error_of($q$SELECT mk_give_expo_leads(ARRAY['30000000-0000-0000-0000-000000000257']::uuid[], '00000000-0000-0000-0000-0000000257a1')$q$) LIKE 'Only marketing members%');
RESET ROLE;
SELECT pg_temp.ok('anon cannot run it', NOT has_function_privilege('anon', 'mk_give_expo_leads(uuid[], uuid)', 'EXECUTE'));
