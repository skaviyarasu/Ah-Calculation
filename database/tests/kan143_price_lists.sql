-- KAN-143 behaviour test: price lists sent are kept against the lead, private like the lead, add-only.
-- Run on a scratch database after all migrations:
--   (echo "BEGIN; SET LOCAL vs_test.scratch = 'yes';"; cat this file; echo ROLLBACK) | psql -At -q -v ON_ERROR_STOP=1   -> every line PASS
-- SCRATCH DATABASE ONLY: it inserts test users, leads and price lists. Never run it on hosted Supabase.
DO $$ BEGIN IF current_setting('vs_test.scratch', true) IS DISTINCT FROM 'yes' THEN
  RAISE EXCEPTION 'Test for a scratch database only: not run, nothing was changed. Never run tests on hosted Supabase.';
END IF; END $$;
SET client_min_messages = warning;

CREATE FUNCTION pg_temp.ok(label text, cond boolean) RETURNS text LANGUAGE sql AS $$ SELECT CASE WHEN cond THEN 'PASS ' ELSE 'FAIL ' END || label $$;
CREATE FUNCTION pg_temp.refused(stmt text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE stmt;
  RETURN false;
EXCEPTION WHEN OTHERS THEN
  RETURN true;
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.ok(text, boolean), pg_temp.refused(text) TO authenticated;

INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-0000000143a1'),  -- admin
  ('00000000-0000-0000-0000-0000000143b1'),  -- sales: Anu
  ('00000000-0000-0000-0000-0000000143b2');  -- sales: Bala
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000143a1', 'admin'),
  ('00000000-0000-0000-0000-0000000143b1', 'sales'),
  ('00000000-0000-0000-0000-0000000143b2', 'sales');
INSERT INTO sp_leads (id, owner_id, name, phone, location) VALUES
  ('14300000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000143b1', 'Ravi', '9000000101', 'Madurai'),
  ('14300000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000143b2', 'Siva', '9000000102', 'Salem');

GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;

-- Anu sends a price list to her lead, then sends it again.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000143b1', false);
INSERT INTO sp_price_lists (id, lead_id, made_by_name, list_date, valid_until, sent_how, lead_name, lead_phone, lead_location, lines) VALUES
  ('14300000-0000-0000-0000-0000000000c1', '14300000-0000-0000-0000-0000000000a1', 'Anu', '2026-12-15', '2026-12-22', 'shared', 'Ravi', '9000000101', 'Madurai',
   '[{"label": "LFP 48 V 30 Ah", "wh": 1440, "rate_per_wh": 11.9, "price": 17136, "gst_pct": 18, "gst": 3084.48, "with_gst": 20220.48}]');
INSERT INTO sp_price_lists (lead_id, made_by_name, list_date, valid_until, sent_how, resent_from, lead_name, lead_phone, lead_location, lines)
  SELECT lead_id, 'Anu', list_date, valid_until, 'downloaded', id, lead_name, lead_phone, lead_location, lines FROM sp_price_lists WHERE id = '14300000-0000-0000-0000-0000000000c1';
SELECT pg_temp.ok('price lists kept against the lead, made by Anu', (SELECT count(*) FROM sp_price_lists WHERE lead_id = '14300000-0000-0000-0000-0000000000a1' AND made_by = '00000000-0000-0000-0000-0000000143b1') = 2);
SELECT pg_temp.ok('the re-send points to the first one', EXISTS (SELECT 1 FROM sp_price_lists WHERE resent_from = '14300000-0000-0000-0000-0000000000c1' AND sent_how = 'downloaded'));
SELECT pg_temp.ok('cannot record a price list for Bala''s lead', pg_temp.refused($q$INSERT INTO sp_price_lists (lead_id, made_by_name, list_date, valid_until, sent_how, lead_name, lead_phone, lines) VALUES ('14300000-0000-0000-0000-0000000000b1', 'Anu', '2026-12-15', '2026-12-22', 'shared', 'Siva', '9000000102', '[{"label": "x"}]')$q$));
SELECT pg_temp.ok('cannot record it as made by someone else', pg_temp.refused($q$INSERT INTO sp_price_lists (lead_id, made_by, made_by_name, list_date, valid_until, sent_how, lead_name, lead_phone, lines) VALUES ('14300000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000143b2', 'Bala', '2026-12-15', '2026-12-22', 'shared', 'Ravi', '9000000101', '[{"label": "x"}]')$q$));
SELECT pg_temp.ok('a price list needs at least one battery', pg_temp.refused($q$INSERT INTO sp_price_lists (lead_id, made_by_name, list_date, valid_until, sent_how, lead_name, lead_phone, lines) VALUES ('14300000-0000-0000-0000-0000000000a1', 'Anu', '2026-12-15', '2026-12-22', 'shared', 'Ravi', '9000000101', '[]')$q$));
SELECT pg_temp.ok('only shared or downloaded', pg_temp.refused($q$INSERT INTO sp_price_lists (lead_id, made_by_name, list_date, valid_until, sent_how, lead_name, lead_phone, lines) VALUES ('14300000-0000-0000-0000-0000000000a1', 'Anu', '2026-12-15', '2026-12-22', 'emailed', 'Ravi', '9000000101', '[{"label": "x"}]')$q$));
SELECT pg_temp.ok('valid until cannot be before the date', pg_temp.refused($q$INSERT INTO sp_price_lists (lead_id, made_by_name, list_date, valid_until, sent_how, lead_name, lead_phone, lines) VALUES ('14300000-0000-0000-0000-0000000000a1', 'Anu', '2026-12-15', '2026-12-14', 'shared', 'Ravi', '9000000101', '[{"label": "x"}]')$q$));
UPDATE sp_price_lists SET lines = '[{"label": "changed"}]';
DELETE FROM sp_price_lists;
RESET ROLE;
SELECT pg_temp.ok('history cannot be changed or deleted by the salesperson',
  (SELECT count(*) FROM sp_price_lists) = 2 AND NOT EXISTS (SELECT 1 FROM sp_price_lists WHERE lines->0->>'label' = 'changed'));

-- Bala sees none of Anu's history; the admin sees all.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000143b2', false);
SELECT pg_temp.ok('Bala sees no price lists of Anu''s leads', (SELECT count(*) FROM sp_price_lists) = 0);
RESET ROLE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000143a1', false);
SELECT pg_temp.ok('admin sees all price lists', (SELECT count(*) FROM sp_price_lists) = 2);
RESET ROLE;

-- Assigned to Bala: the history goes with the lead. Deleting the lead removes its price lists.
UPDATE sp_leads SET owner_id = '00000000-0000-0000-0000-0000000143b2' WHERE id = '14300000-0000-0000-0000-0000000000a1';
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000143b2', false);
SELECT pg_temp.ok('the history goes with the lead to its new salesperson', (SELECT count(*) FROM sp_price_lists) = 2);
DELETE FROM sp_leads WHERE id = '14300000-0000-0000-0000-0000000000a1';
RESET ROLE;
SELECT pg_temp.ok('deleting the lead removes its price lists', (SELECT count(*) FROM sp_price_lists) = 0);
SELECT pg_temp.ok('RLS on', (SELECT relrowsecurity FROM pg_class WHERE relname = 'sp_price_lists'));
