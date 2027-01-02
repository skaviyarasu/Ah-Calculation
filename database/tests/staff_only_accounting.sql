-- Accounting and inventory data for staff only: nobody without signing in, no login without a role, no dealer.
-- Run on a scratch database after all migrations:
--   (echo "BEGIN; SET LOCAL vs_test.scratch = 'yes';"; cat this file; echo ROLLBACK) | psql -At -q -v ON_ERROR_STOP=1   -> every line PASS
-- SCRATCH DATABASE ONLY. Never run it on hosted Supabase.
DO $$ BEGIN IF current_setting('vs_test.scratch', true) IS DISTINCT FROM 'yes' THEN
  RAISE EXCEPTION 'Test for a scratch database only: not run, nothing was changed. Never run tests on hosted Supabase.';
END IF; END $$;
SET client_min_messages = warning;
CREATE FUNCTION pg_temp.ok(label text, cond boolean) RETURNS text LANGUAGE sql AS $$ SELECT CASE WHEN cond THEN 'PASS ' ELSE 'FAIL ' END || label $$;
CREATE FUNCTION pg_temp.error_of(stmt text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN EXECUTE stmt; RETURN NULL; EXCEPTION WHEN OTHERS THEN RETURN SQLERRM; END $$;

INSERT INTO role_catalog (role, label) VALUES ('dealer', 'Dealer'), ('t_staff', 'Staff') ON CONFLICT DO NOTHING;
INSERT INTO auth.users (id) VALUES ('00000000-0000-0000-0000-0000005b00a1'), ('00000000-0000-0000-0000-0000005b00b1'), ('00000000-0000-0000-0000-0000005b00c1'), ('00000000-0000-0000-0000-0000005b00d1');
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000005b00a1', 't_staff'), ('00000000-0000-0000-0000-0000005b00b1', 'dealer'),
  ('00000000-0000-0000-0000-0000005b00d1', 'dealer'), ('00000000-0000-0000-0000-0000005b00d1', 't_staff');  -- c1 has no role
INSERT INTO contacts (id, contact_type, contact_name) VALUES ('70000000-0000-0000-0000-0000005b0001', 'customer', 'Ravi');
INSERT INTO invoices (invoice_number, customer_id, total_amount) VALUES ('T-1', '70000000-0000-0000-0000-0000005b0001', 100);
INSERT INTO bank_accounts (account_name, account_number, bank_name, account_type) VALUES ('Main', '1', 'Bank', 'savings');
-- Supabase's default grants
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated, anon;
REVOKE ALL ON branch_stock_snapshot, battery_optimization_summary FROM anon, authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated, anon;

-- "contacts/invoices/bank accounts" the user sees, then whether a customer can be added and the receivables read
CREATE FUNCTION pg_temp.sees(who text, api_role text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE r text; BEGIN
  PERFORM set_config('request.jwt.claim.sub', who, true), set_config('request.jwt.claim.role', api_role, true);
  EXECUTE format('SET LOCAL ROLE %I', api_role);
  r := (SELECT count(*) FROM contacts) || '/' || (SELECT count(*) FROM invoices) || '/' || (SELECT count(*) FROM bank_accounts)
    || CASE WHEN pg_temp.error_of('INSERT INTO contacts (contact_type, contact_name) VALUES (''customer'', ''X'')') IS NULL THEN ' adds' ELSE ' no add' END
    || CASE WHEN pg_temp.error_of('SELECT * FROM get_accounts_receivable_summary()') IS NULL THEN ' sums' ELSE ' no sums' END;
  RESET ROLE;
  RETURN r;
END $$;
SELECT pg_temp.ok('staff as before', pg_temp.sees('00000000-0000-0000-0000-0000005b00a1', 'authenticated') = '1/1/1 adds sums');
SELECT pg_temp.ok('a dealer: nothing', pg_temp.sees('00000000-0000-0000-0000-0000005b00b1', 'authenticated') = '0/0/0 no add no sums');
SELECT pg_temp.ok('a login without a role: nothing', pg_temp.sees('00000000-0000-0000-0000-0000005b00c1', 'authenticated') = '0/0/0 no add no sums');
SELECT pg_temp.ok('a dealer who was also given a staff role: still nothing', pg_temp.sees('00000000-0000-0000-0000-0000005b00d1', 'authenticated') = '0/0/0 no add no sums');
SELECT pg_temp.ok('without signing in: nothing', pg_temp.sees('', 'anon') = '0/0/0 no add no sums');
SELECT pg_temp.ok('every table with an open read rule is covered', NOT EXISTS (
  SELECT 1 FROM pg_policies p WHERE schemaname = 'public' AND permissive = 'PERMISSIVE'
     AND (COALESCE(qual, with_check) = 'true' OR COALESCE(qual, with_check) IN ('(auth.role() = ''authenticated''::text)', '(auth.uid() IS NOT NULL)'))
     AND tablename NOT IN ('branches', 'organizations', 'role_catalog', 'role_permissions')
     AND NOT EXISTS (SELECT 1 FROM pg_policies s WHERE s.tablename = p.tablename AND s.policyname = 'Staff only' AND s.permissive = 'RESTRICTIVE')));
SELECT pg_temp.ok('the two open views are closed', NOT has_table_privilege('authenticated', 'branch_stock_snapshot', 'SELECT') AND NOT has_table_privilege('authenticated', 'battery_optimization_summary', 'SELECT'));
