-- KAN-227 behaviour test: managing expo leads. Status, follow-ups kept as history (mk_record_follow_up), the
-- marketing admin assigns leads to members and merges two leads with the same mobile (mk_merge_expo_leads).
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

INSERT INTO role_catalog (role, label) VALUES ('t227_mk_mgr', 'Marketing Manager') ON CONFLICT DO NOTHING;
INSERT INTO role_permissions (role, permission, resource) VALUES ('t227_mk_mgr', 'admin_marketing', 'marketing');
INSERT INTO auth.users (id, raw_user_meta_data) VALUES
  ('00000000-0000-0000-0000-0000000227b1', '{"full_name": "Anu"}'),     -- marketing
  ('00000000-0000-0000-0000-0000000227b2', '{"full_name": "Bala"}'),    -- marketing
  ('00000000-0000-0000-0000-0000000227c1', '{"full_name": "Chitra"}'),  -- marketing manager
  ('00000000-0000-0000-0000-0000000227d1', '{"full_name": "Dinesh"}');  -- sales
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000227b1', 'marketing'),
  ('00000000-0000-0000-0000-0000000227b2', 'marketing'),
  ('00000000-0000-0000-0000-0000000227c1', 't227_mk_mgr'),
  ('00000000-0000-0000-0000-0000000227d1', 'sales');
-- Anu's two leads and Bala's lead with the same mobile as Anu's first
INSERT INTO mk_expo_leads (id, owner_id, event_name, name, mobile, segment, follow_up_on, follow_up_how, notes) VALUES
  ('30000000-0000-0000-0000-000000000227', '00000000-0000-0000-0000-0000000227b1', 'EV Expo Chennai', 'Ravi', '9876543210', 'ev_owner', '2026-12-27', 'call', 'Wants 60V'),
  ('30000000-0000-0000-0000-000000000228', '00000000-0000-0000-0000-0000000227b1', 'EV Expo Chennai', 'Meena', '9876500000', 'architect', NULL, NULL, NULL),
  ('30000000-0000-0000-0000-000000000229', '00000000-0000-0000-0000-0000000227b2', 'EV Expo Chennai', 'Ravi K', '9876543210', 'ev_buyer', NULL, NULL, 'Has a 2-wheeler shop');

GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
SET ROLE authenticated;

-- Anu follows up
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000227b1', false);
SELECT pg_temp.ok('new leads start as new', (SELECT bool_and(status = 'new') FROM mk_expo_leads));
SELECT (mk_record_follow_up('30000000-0000-0000-0000-000000000227', 'call', 'Called, wants a quote for 60V 40Ah', 'interested', NULL, '2026-12-30', 'send_quote')).status;
SELECT pg_temp.ok('follow-up sets status and next follow-up',
  (SELECT status = 'interested' AND follow_up_on = '2026-12-30' AND follow_up_how = 'send_quote' FROM mk_expo_leads WHERE id = '30000000-0000-0000-0000-000000000227'));
SELECT pg_temp.ok('follow-up kept in the history with status before and after, by Anu',
  (SELECT count(*) = 1 AND bool_and(status_before = 'new' AND status_after = 'interested' AND recorded_by = '00000000-0000-0000-0000-0000000227b1' AND how = 'call')
     FROM mk_expo_lead_follow_ups WHERE lead_id = '30000000-0000-0000-0000-000000000227'));
SELECT pg_temp.ok('not interested needs a reason',
  pg_temp.error_of($q$SELECT mk_record_follow_up('30000000-0000-0000-0000-000000000228', 'whatsapp', 'No reply', 'not_interested', NULL, NULL, NULL)$q$) LIKE '%status_reason_check%');
SELECT pg_temp.ok('a refused follow-up leaves no history line',
  NOT EXISTS (SELECT 1 FROM mk_expo_lead_follow_ups WHERE lead_id = '30000000-0000-0000-0000-000000000228'));
SELECT pg_temp.ok('not interested cannot have a next follow-up',
  pg_temp.error_of($q$SELECT mk_record_follow_up('30000000-0000-0000-0000-000000000228', 'call', 'Not now', 'not_interested', 'Budget', '2027-01-05', 'call')$q$) LIKE '%closed_check%');
SELECT (mk_record_follow_up('30000000-0000-0000-0000-000000000228', 'visit', 'Visited office, using another brand', 'not_interested', 'Bought from a competitor', NULL, NULL)).status;
SELECT pg_temp.ok('not interested with reason saved',
  (SELECT status = 'not_interested' AND status_reason = 'Bought from a competitor' AND follow_up_on IS NULL FROM mk_expo_leads WHERE id = '30000000-0000-0000-0000-000000000228'));
SELECT pg_temp.ok('history cannot be changed or removed',
  (SELECT count(*) FROM (SELECT 1) x WHERE true) = 1
  AND (pg_temp.error_of($q$UPDATE mk_expo_lead_follow_ups SET outcome = 'x'$q$) IS NULL)
  AND (SELECT bool_and(outcome <> 'x') FROM mk_expo_lead_follow_ups));
DELETE FROM mk_expo_lead_follow_ups;
SELECT pg_temp.ok('delete of history does nothing', (SELECT count(*) FROM mk_expo_lead_follow_ups) = 2);
SELECT pg_temp.ok('follow-up on someone else''s lead refused',
  pg_temp.error_of($q$SELECT mk_record_follow_up('30000000-0000-0000-0000-000000000229', 'call', 'x', 'contacted', NULL, NULL, NULL)$q$) LIKE '%not yours%');
SELECT pg_temp.ok('member cannot assign own lead to Bala',
  pg_temp.error_of($q$UPDATE mk_expo_leads SET owner_id = '00000000-0000-0000-0000-0000000227b2' WHERE id = '30000000-0000-0000-0000-000000000228'$q$) LIKE '%only the marketing admin%');
SELECT pg_temp.ok('member cannot merge', pg_temp.error_of($q$SELECT mk_merge_expo_leads('30000000-0000-0000-0000-000000000227', '30000000-0000-0000-0000-000000000229')$q$) LIKE '%Only the marketing admin%');

-- Bala does not see Anu's follow-ups
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000227b2', false);
SELECT pg_temp.ok('other member sees none of Anu''s follow-ups', (SELECT count(*) FROM mk_expo_lead_follow_ups) = 0);

-- Sales sees nothing
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000227d1', false);
SELECT pg_temp.ok('sales sees no follow-ups and no team names', (SELECT count(*) FROM mk_expo_lead_follow_ups) = 0 AND NOT EXISTS (SELECT 1 FROM mk_team_names()));

-- Marketing manager assigns and merges
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000227c1', false);
SELECT pg_temp.ok('manager sees all follow-ups', (SELECT count(*) FROM mk_expo_lead_follow_ups) = 2);
UPDATE mk_expo_leads SET owner_id = '00000000-0000-0000-0000-0000000227b2' WHERE id = '30000000-0000-0000-0000-000000000228';
SELECT pg_temp.ok('manager assigned Meena to Bala, recorded who and when',
  (SELECT owner_id = '00000000-0000-0000-0000-0000000227b2' AND assigned_by = '00000000-0000-0000-0000-0000000227c1' AND assigned_at IS NOT NULL FROM mk_expo_leads WHERE id = '30000000-0000-0000-0000-000000000228'));
SELECT pg_temp.ok('assigning to a member who has the same mobile refused',
  pg_temp.error_of($q$UPDATE mk_expo_leads SET owner_id = '00000000-0000-0000-0000-0000000227b2' WHERE id = '30000000-0000-0000-0000-000000000227'$q$) LIKE '%owner_id_mobile_key%');
SELECT pg_temp.ok('merging leads with different mobiles refused',
  pg_temp.error_of($q$SELECT mk_merge_expo_leads('30000000-0000-0000-0000-000000000227', '30000000-0000-0000-0000-000000000228')$q$) LIKE '%same mobile%');
SELECT (mk_merge_expo_leads('30000000-0000-0000-0000-000000000227', '30000000-0000-0000-0000-000000000229')).id;
SELECT pg_temp.ok('merge removed Bala''s copy', NOT EXISTS (SELECT 1 FROM mk_expo_leads WHERE id = '30000000-0000-0000-0000-000000000229'));
SELECT pg_temp.ok('merge kept Anu''s lead with both notes and its own follow-up',
  (SELECT notes = E'Wants 60V\nFrom Bala''s lead: Has a 2-wheeler shop' AND follow_up_on = '2026-12-30' AND status = 'interested' FROM mk_expo_leads WHERE id = '30000000-0000-0000-0000-000000000227'));
SELECT pg_temp.ok('merge note in the history',
  EXISTS (SELECT 1 FROM mk_expo_lead_follow_ups WHERE lead_id = '30000000-0000-0000-0000-000000000227' AND how IS NULL AND outcome LIKE 'Merged with the lead recorded by Bala%'));

-- Anu sees the merged history on her lead
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000227b1', false);
SELECT pg_temp.ok('Anu sees 2 history lines on Ravi, none of Meena''s now', (SELECT count(*) FROM mk_expo_lead_follow_ups) = 2 AND (SELECT count(*) FROM mk_expo_leads) = 1);
RESET ROLE;
