-- KAN-144 behaviour test: need lines in V / Ah / quantity, lead type and stage, stage log, chances per stage.
-- Run on a scratch database after all migrations:
--   (echo "BEGIN; SET LOCAL vs_test.scratch = 'yes';"; cat this file; echo ROLLBACK) | psql -At -q -v ON_ERROR_STOP=1   -> every line PASS
-- SCRATCH DATABASE ONLY: it inserts test users, leads and needs. Never run it on hosted Supabase.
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
  ('00000000-0000-0000-0000-0000000144a1'),  -- admin
  ('00000000-0000-0000-0000-0000000144b1'),  -- sales: Anu
  ('00000000-0000-0000-0000-0000000144b2');  -- sales: Bala
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000144a1', 'admin'),
  ('00000000-0000-0000-0000-0000000144b1', 'sales'),
  ('00000000-0000-0000-0000-0000000144b2', 'sales');
INSERT INTO sp_packs (id, chemistry, voltage_v, capacity_ah) VALUES
  ('14400000-0000-0000-0000-000000000001', 'LFP', 51.2, 32);

SELECT pg_temp.ok('default chances 10 / 40 / 70 / 100 / 0',
  (SELECT string_agg(stage || '=' || chance_pct::int, ',' ORDER BY chance_pct) FROM sp_stage_chances) = 'lost=0,lead=10,prospect=40,negotiation=70,customer=100');

-- Supabase's default grants (the scratch database lacks them)
GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;

-- Anu (sales)
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000144b1', false);
INSERT INTO sp_leads (id, name, phone, location) VALUES ('14400000-0000-0000-0000-0000000000a1', 'Ravi', '9000000144', 'Madurai');
SELECT pg_temp.ok('new lead: end customer, stage lead', (SELECT lead_type = 'end_customer' AND stage = 'lead' FROM sp_leads WHERE id = '14400000-0000-0000-0000-0000000000a1'));
SELECT pg_temp.ok('adding a lead logs its first stage', (SELECT count(*) FROM sp_lead_stage_log WHERE lead_id = '14400000-0000-0000-0000-0000000000a1' AND from_stage IS NULL AND to_stage = 'lead') = 1);

INSERT INTO sp_lead_needs (lead_id, voltage_v, capacity_ah, quantity, chemistry, use_for) VALUES
  ('14400000-0000-0000-0000-0000000000a1', 48, 31.5, 20, 'LFP', 'e-rickshaw'),
  ('14400000-0000-0000-0000-0000000000a1', 60, 30, 5, NULL, NULL);
SELECT pg_temp.ok('need lines kept: 48 V x 31.5 Ah x 20 = 30.24 kWh',
  (SELECT sum(voltage_v * capacity_ah * quantity) / 1000 FROM sp_lead_needs WHERE lead_id = '14400000-0000-0000-0000-0000000000a1' AND voltage_v = 48) = 30.24);
UPDATE sp_lead_needs SET pack_id = '14400000-0000-0000-0000-000000000001' WHERE voltage_v = 48;
SELECT pg_temp.ok('a need can be matched to our pack', (SELECT count(*) FROM sp_lead_needs WHERE pack_id IS NOT NULL) = 1);
SELECT pg_temp.ok('quantity 0 refused', pg_temp.refused($q$INSERT INTO sp_lead_needs (lead_id, voltage_v, capacity_ah, quantity) VALUES ('14400000-0000-0000-0000-0000000000a1', 48, 30, 0)$q$));
SELECT pg_temp.ok('voltage 0 refused', pg_temp.refused($q$INSERT INTO sp_lead_needs (lead_id, voltage_v, capacity_ah, quantity) VALUES ('14400000-0000-0000-0000-0000000000a1', 0, 30, 1)$q$));
SELECT pg_temp.ok('unknown chemistry refused', pg_temp.refused($q$INSERT INTO sp_lead_needs (lead_id, voltage_v, capacity_ah, quantity, chemistry) VALUES ('14400000-0000-0000-0000-0000000000a1', 48, 30, 1, 'LCO')$q$));

UPDATE sp_leads SET stage = 'prospect', lead_type = 'dealer', expected_close = '2027-01-01' WHERE id = '14400000-0000-0000-0000-0000000000a1';
SELECT pg_temp.ok('stage change logged (lead to prospect, by Anu)', (SELECT count(*) FROM sp_lead_stage_log WHERE from_stage = 'lead' AND to_stage = 'prospect' AND changed_by = '00000000-0000-0000-0000-0000000144b1') = 1);
UPDATE sp_leads SET name = 'Ravi K' WHERE id = '14400000-0000-0000-0000-0000000000a1';
SELECT pg_temp.ok('a change other than the stage is not logged', (SELECT count(*) FROM sp_lead_stage_log WHERE lead_id = '14400000-0000-0000-0000-0000000000a1') = 2);
SELECT pg_temp.ok('expected close must be the first of a month', pg_temp.refused($q$UPDATE sp_leads SET expected_close = '2027-01-15' WHERE id = '14400000-0000-0000-0000-0000000000a1'$q$));
SELECT pg_temp.ok('unknown stage refused', pg_temp.refused($q$UPDATE sp_leads SET stage = 'won' WHERE id = '14400000-0000-0000-0000-0000000000a1'$q$));
SELECT pg_temp.ok('lost without a reason refused', pg_temp.refused($q$UPDATE sp_leads SET stage = 'lost' WHERE id = '14400000-0000-0000-0000-0000000000a1'$q$));
UPDATE sp_leads SET stage = 'lost', lost_reason = 'Price too high' WHERE id = '14400000-0000-0000-0000-0000000000a1';
SELECT pg_temp.ok('lost with a reason; reason in the log', (SELECT count(*) FROM sp_lead_stage_log WHERE to_stage = 'lost' AND lost_reason = 'Price too high') = 1);
UPDATE sp_leads SET stage = 'negotiation' WHERE id = '14400000-0000-0000-0000-0000000000a1';
SELECT pg_temp.ok('reopened: lost reason cleared', (SELECT lost_reason IS NULL AND stage = 'negotiation' FROM sp_leads WHERE id = '14400000-0000-0000-0000-0000000000a1'));
UPDATE sp_lead_stage_log SET to_stage = 'customer';
SELECT pg_temp.ok('the stage log cannot be changed', (SELECT count(*) FROM sp_lead_stage_log WHERE to_stage = 'customer') = 0);
DELETE FROM sp_lead_stage_log;
SELECT pg_temp.ok('the stage log cannot be deleted', (SELECT count(*) FROM sp_lead_stage_log WHERE lead_id = '14400000-0000-0000-0000-0000000000a1') = 4);
SELECT pg_temp.ok('the stage log cannot be written by hand', pg_temp.refused($q$INSERT INTO sp_lead_stage_log (lead_id, to_stage) VALUES ('14400000-0000-0000-0000-0000000000a1', 'customer')$q$));
SELECT pg_temp.ok('salesperson reads the chances', (SELECT count(*) FROM sp_stage_chances) = 5);
UPDATE sp_stage_chances SET chance_pct = 90 WHERE stage = 'lead';
SELECT pg_temp.ok('salesperson cannot change a chance', (SELECT chance_pct FROM sp_stage_chances WHERE stage = 'lead') = 10);

-- Bala (another salesperson) sees none of Anu's needs or log
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000144b2', false);
SELECT pg_temp.ok('Bala sees no needs or stage log of Anu', (SELECT count(*) FROM sp_lead_needs) = 0 AND (SELECT count(*) FROM sp_lead_stage_log) = 0);
SELECT pg_temp.ok('Bala cannot add a need to Anu''s lead', pg_temp.refused($q$INSERT INTO sp_lead_needs (lead_id, voltage_v, capacity_ah, quantity) VALUES ('14400000-0000-0000-0000-0000000000a1', 48, 30, 1)$q$));

-- Admin
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000144a1', false);
SELECT pg_temp.ok('admin sees the needs and the log', (SELECT count(*) FROM sp_lead_needs) = 2 AND (SELECT count(*) FROM sp_lead_stage_log WHERE lead_id = '14400000-0000-0000-0000-0000000000a1') = 4);
UPDATE sp_stage_chances SET chance_pct = 15 WHERE stage = 'lead';
SELECT pg_temp.ok('admin changes a chance; who and when stamped', (SELECT chance_pct = 15 AND updated_by = '00000000-0000-0000-0000-0000000144a1' FROM sp_stage_chances WHERE stage = 'lead'));
SELECT pg_temp.ok('chance above 100 refused', pg_temp.refused($q$UPDATE sp_stage_chances SET chance_pct = 120 WHERE stage = 'lead'$q$));
DELETE FROM sp_leads WHERE id = '14400000-0000-0000-0000-0000000000a1';
SELECT pg_temp.ok('deleting the lead removes its needs and log', (SELECT count(*) FROM sp_lead_needs) = 0 AND (SELECT count(*) FROM sp_lead_stage_log WHERE lead_id = '14400000-0000-0000-0000-0000000000a1') = 0);
RESET ROLE;
SELECT pg_temp.ok('RLS on for the new tables', (SELECT bool_and(relrowsecurity) FROM pg_class WHERE relname IN ('sp_lead_needs', 'sp_lead_stage_log', 'sp_stage_chances')));
