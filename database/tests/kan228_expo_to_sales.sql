-- KAN-228 behaviour test: the marketing admin hands an interested expo lead to a salesperson.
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

INSERT INTO role_catalog (role, label) VALUES ('t228_mk_mgr', 'Marketing Manager') ON CONFLICT DO NOTHING;
INSERT INTO role_permissions (role, permission, resource) VALUES ('t228_mk_mgr', 'admin_marketing', 'marketing');
INSERT INTO auth.users (id, raw_user_meta_data) VALUES
  ('00000000-0000-0000-0000-0000000228b1', '{"full_name": "Anu"}'),     -- marketing
  ('00000000-0000-0000-0000-0000000228c1', '{"full_name": "Chitra"}'),  -- marketing manager
  ('00000000-0000-0000-0000-0000000228d1', '{"full_name": "Dinesh"}'),  -- sales
  ('00000000-0000-0000-0000-0000000228d2', '{"full_name": "Esther"}');  -- sales, already has Ravi's phone
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000228b1', 'marketing'),
  ('00000000-0000-0000-0000-0000000228c1', 't228_mk_mgr'),
  ('00000000-0000-0000-0000-0000000228d1', 'sales'),
  ('00000000-0000-0000-0000-0000000228d2', 'sales');
INSERT INTO mk_expo_leads (id, owner_id, event_name, name, mobile, segment, notes, status) VALUES
  ('40000000-0000-0000-0000-000000000228', '00000000-0000-0000-0000-0000000228b1', 'EV Expo Chennai', 'Ravi', '9876543210', 'ev_owner', 'Wants 60V', 'interested'),
  ('40000000-0000-0000-0000-000000000229', '00000000-0000-0000-0000-0000000228b1', 'EV Expo Chennai', 'Meena', '9876500000', 'architect', NULL, 'contacted'),
  ('40000000-0000-0000-0000-000000000230', '00000000-0000-0000-0000-0000000228b1', 'EV Expo Chennai', 'Kumar', '9123456789', 'electrician', NULL, 'interested');
INSERT INTO mk_expo_lead_follow_ups (lead_id, recorded_by, how, outcome, status_before, status_after) VALUES
  ('40000000-0000-0000-0000-000000000228', '00000000-0000-0000-0000-0000000228b1', 'call', 'Wants a quote for 60V 40Ah', 'new', 'interested');
INSERT INTO sp_leads (id, owner_id, name, phone, location) VALUES
  ('50000000-0000-0000-0000-000000000228', '00000000-0000-0000-0000-0000000228d2', 'Kumar Electricals', '9123456789', 'Tambaram');

GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
SET ROLE authenticated;

-- Anu (member) cannot hand over
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000228b1', false);
SELECT pg_temp.ok('member cannot hand over',
  pg_temp.error_of($q$SELECT mk_hand_over_to_sales('40000000-0000-0000-0000-000000000228', '00000000-0000-0000-0000-0000000228d1', 'Anna Nagar', NULL)$q$) LIKE '%Only the marketing admin%');
SELECT pg_temp.ok('member gets no salespeople', NOT EXISTS (SELECT 1 FROM mk_salespeople()));

-- Chitra (marketing manager) hands over
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000228c1', false);
SELECT pg_temp.ok('manager sees the two salespeople', (SELECT array_agg(name ORDER BY name) FROM mk_salespeople()) @> ARRAY['Dinesh', 'Esther'] AND NOT EXISTS (SELECT 1 FROM mk_salespeople() WHERE name IN ('Anu', 'Chitra')));
SELECT pg_temp.ok('only an interested lead',
  pg_temp.error_of($q$SELECT mk_hand_over_to_sales('40000000-0000-0000-0000-000000000229', '00000000-0000-0000-0000-0000000228d1', 'Adyar', NULL)$q$) LIKE '%Only an interested lead%');
SELECT pg_temp.ok('only to a salesperson',
  pg_temp.error_of($q$SELECT mk_hand_over_to_sales('40000000-0000-0000-0000-000000000228', '00000000-0000-0000-0000-0000000228b1', 'Anna Nagar', NULL)$q$) LIKE '%Pick a salesperson%');
SELECT pg_temp.ok('location needed',
  pg_temp.error_of($q$SELECT mk_hand_over_to_sales('40000000-0000-0000-0000-000000000228', '00000000-0000-0000-0000-0000000228d1', '  ', NULL)$q$) LIKE '%Type the location%');
SELECT pg_temp.ok('map link must be a link',
  pg_temp.error_of($q$SELECT mk_hand_over_to_sales('40000000-0000-0000-0000-000000000228', '00000000-0000-0000-0000-0000000228d1', 'Anna Nagar', 'near the bus stand')$q$) LIKE '%map link%');
SELECT (mk_hand_over_to_sales('40000000-0000-0000-0000-000000000228', '00000000-0000-0000-0000-0000000228d1', ' Anna Nagar ', 'https://maps.app.goo.gl/x')).status;
SELECT pg_temp.ok('expo lead converted, linked, handed to Dinesh by Chitra, no next follow-up',
  (SELECT status = 'converted' AND sales_lead_id IS NOT NULL AND handed_over_to = '00000000-0000-0000-0000-0000000228d1' AND handed_over_by = '00000000-0000-0000-0000-0000000228c1' AND handed_over_at IS NOT NULL AND follow_up_on IS NULL
     FROM mk_expo_leads WHERE id = '40000000-0000-0000-0000-000000000228'));
SELECT pg_temp.ok('hand-over line in the history',
  EXISTS (SELECT 1 FROM mk_expo_lead_follow_ups WHERE lead_id = '40000000-0000-0000-0000-000000000228' AND outcome = 'Handed to Sales: Dinesh (Anna Nagar).' AND status_after = 'converted'));
SELECT pg_temp.ok('manager sees the Sales stage', (SELECT salesperson = 'Dinesh' AND stage = 'lead' FROM mk_sales_progress() WHERE expo_lead_id = '40000000-0000-0000-0000-000000000228'));
SELECT pg_temp.ok('manager cannot read the Sales lead itself', NOT EXISTS (SELECT 1 FROM sp_leads));
SELECT pg_temp.ok('handed twice refused',
  pg_temp.error_of($q$SELECT mk_hand_over_to_sales('40000000-0000-0000-0000-000000000228', '00000000-0000-0000-0000-0000000228d2', 'Anna Nagar', NULL)$q$) LIKE '%already handed%');
SELECT pg_temp.ok('handed lead cannot be changed',
  pg_temp.error_of($q$UPDATE mk_expo_leads SET notes = 'x' WHERE id = '40000000-0000-0000-0000-000000000228'$q$) LIKE '%handed to Sales and cannot be changed%');
SELECT pg_temp.ok('handed lead cannot be given to another member',
  pg_temp.error_of($q$UPDATE mk_expo_leads SET owner_id = '00000000-0000-0000-0000-0000000228c1' WHERE id = '40000000-0000-0000-0000-000000000228'$q$) LIKE '%handed to Sales%');
SELECT pg_temp.ok('handed lead cannot be removed',
  pg_temp.error_of($q$DELETE FROM mk_expo_leads WHERE id = '40000000-0000-0000-0000-000000000228'$q$) LIKE '%cannot be removed%');
SELECT pg_temp.ok('no follow-up on a handed lead',
  pg_temp.error_of($q$SELECT mk_record_follow_up('40000000-0000-0000-0000-000000000228', 'call', 'x', 'interested', NULL, NULL, NULL)$q$) LIKE '%salesperson follows it up%');
-- Kumar: Esther already has this phone -> her lead is used, note added
SELECT (mk_hand_over_to_sales('40000000-0000-0000-0000-000000000230', '00000000-0000-0000-0000-0000000228d2', 'Tambaram', NULL)).sales_lead_id = '50000000-0000-0000-0000-000000000228';

-- Dinesh (sales) sees his new lead with the expo note and a call for today
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000228d1', false);
SELECT pg_temp.ok('salesperson has the lead with location, map, assigned by Chitra',
  (SELECT count(*) = 1 AND bool_and(name = 'Ravi' AND phone = '9876543210' AND location = 'Anna Nagar' AND map_link = 'https://maps.app.goo.gl/x' AND source = 'expo' AND assigned_by = '00000000-0000-0000-0000-0000000228c1' AND stage = 'lead') FROM sp_leads));
SELECT pg_temp.ok('expo note has expo, member, segment, notes and follow-ups',
  (SELECT source_note LIKE 'From the expo: EV Expo Chennai, recorded by Anu on % Segment: EV owner.%' AND source_note LIKE '%Notes: Wants 60V%' AND source_note LIKE '%call: Wants a quote for 60V 40Ah%' FROM sp_leads));
SELECT pg_temp.ok('a planned call for today', (SELECT count(*) = 1 AND bool_and(kind = 'call' AND status = 'planned' AND due_on = (now() AT TIME ZONE 'Asia/Kolkata')::date) FROM sp_activities));
SELECT pg_temp.ok('salesperson sees no expo leads', NOT EXISTS (SELECT 1 FROM mk_expo_leads) AND NOT EXISTS (SELECT 1 FROM mk_sales_progress()));
UPDATE sp_leads SET stage = 'prospect';

-- Esther: her existing lead kept, note added, one lead only
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000228d2', false);
SELECT pg_temp.ok('existing lead used (no second lead), keeps its name and location, gets the note',
  (SELECT count(*) = 1 AND bool_and(name = 'Kumar Electricals' AND location = 'Tambaram' AND source = 'expo' AND source_note LIKE 'From the expo:%Segment: Electrician.%') FROM sp_leads));

-- Chitra sees the new stage; Anu (the member) sees it on her lead too
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000228c1', false);
SELECT pg_temp.ok('manager sees the stage move to prospect', (SELECT stage = 'prospect' FROM mk_sales_progress() WHERE expo_lead_id = '40000000-0000-0000-0000-000000000228'));
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000228b1', false);
SELECT pg_temp.ok('member sees the stage of her handed leads', (SELECT count(*) FROM mk_sales_progress()) = 2);

-- Sales removes the lead: the link is cleared, the expo lead stays
RESET ROLE;
DELETE FROM sp_leads WHERE owner_id = '00000000-0000-0000-0000-0000000228d1';
SELECT pg_temp.ok('Sales lead removed: expo lead kept, link cleared, still handed over',
  (SELECT sales_lead_id IS NULL AND handed_over_at IS NOT NULL AND status = 'converted' FROM mk_expo_leads WHERE id = '40000000-0000-0000-0000-000000000228'));
