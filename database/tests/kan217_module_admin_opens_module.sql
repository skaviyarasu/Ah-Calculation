-- KAN-217: a module's admin right also opens that module. Run on a scratch database only.
-- Fresh scratch PG: the guard below refuses anything else.
DO $$ BEGIN IF current_setting('vs_test.scratch', true) IS DISTINCT FROM 'yes' THEN RAISE EXCEPTION 'Scratch database only: SET LOCAL vs_test.scratch = ''yes'' first.'; END IF; END $$;
INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-0000-0000-000000002171', 'svc-admin@test'),
  ('00000000-0000-0000-0000-000000002172', 'sales-admin@test'),
  ('00000000-0000-0000-0000-000000002173', 'nobody@test');
INSERT INTO role_catalog (role, label) VALUES ('t217_svc', 'T217 service admin'), ('t217_sales', 'T217 sales admin'), ('t217_none', 'T217 none');
INSERT INTO role_permissions (role, permission, resource) VALUES ('t217_svc', 'admin_service', 'vehicle_service'), ('t217_sales', 'admin_sales', 'sales');
INSERT INTO user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-000000002171', 't217_svc'),
  ('00000000-0000-0000-0000-000000002172', 't217_sales'),
  ('00000000-0000-0000-0000-000000002173', 't217_none');
CREATE TEMP TABLE r (n int, name text, got boolean, want boolean);
CREATE FUNCTION pg_temp.check_as(uid uuid) RETURNS void LANGUAGE plpgsql AS $$ BEGIN PERFORM set_config('request.jwt.claim.sub', uid::text, true); PERFORM set_config('request.jwt.claims', json_build_object('sub', uid)::text, true); END $$;
SELECT pg_temp.check_as('00000000-0000-0000-0000-000000002171');
INSERT INTO r VALUES (1, 'service admin views job cards', vehicle_service_can('view_job_cards'), true),
                     (2, 'service admin is not given manage_job_cards', vehicle_service_can('manage_job_cards'), false),
                     (3, 'service admin is service admin', vs_is_service_admin(), true),
                     (4, 'service admin gets no sales', sp_can('use_price_calculator'), false);
SELECT pg_temp.check_as('00000000-0000-0000-0000-000000002172');
INSERT INTO r VALUES (5, 'sales admin uses sales screens', sp_can('use_price_calculator'), true),
                     (6, 'sales admin is not given manage_prices', sp_can('manage_prices'), false),
                     (7, 'sales admin gets no job cards', vehicle_service_can('view_job_cards'), false);
SELECT pg_temp.check_as('00000000-0000-0000-0000-000000002173');
INSERT INTO r VALUES (8, 'no rights: no job cards', vehicle_service_can('view_job_cards'), false),
                     (9, 'no rights: no sales', sp_can('use_price_calculator'), false);
SELECT n, name, CASE WHEN got IS NOT DISTINCT FROM want THEN 'PASS' ELSE 'FAIL' END AS result FROM r ORDER BY n;
SELECT count(*) FILTER (WHERE got IS NOT DISTINCT FROM want) || '/' || count(*) AS passed FROM r;
