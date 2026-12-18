-- KAN-167: module admin permissions. Administrator passes every check in every module; these let an admin give
-- admin rights for ONE module instead:
--   admin_service      (vehicle_service): reopen a job card, move it back a phase, close it without a delivery
--   admin_sales        (sales):           all leads and assigning, team views, targets, plan approval, challenges,
--                                          order validation
--   admin_cell_grading (cell_grouping):   grading history, Unassigned cells (NA) page, devices, office network
-- Each check that was is_current_user_admin() in those modules now asks the module helper (Administrator OR the
-- module permission). Users, roles and permissions (Admin Studio) stay Administrator only.
-- KAN-168: use_job_optimizer (jobs): Pack manufacturing / Job Optimizer only for roles given it (creator, verifier).

-- Create "cell_grouping_is_admin" function
CREATE FUNCTION "cell_grouping_is_admin" () RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT is_current_user_admin() OR current_user_has_any_permission('admin_cell_grading', 'cell_grouping'); $$;
-- Set comment to function: "cell_grouping_is_admin"
COMMENT ON FUNCTION "cell_grouping_is_admin" IS 'KAN-167: Administrator, or a role with admin_cell_grading (cell_grouping): grading history, NA page, devices and office network.';
-- Modify "Devices read by admins" policy
ALTER POLICY "Devices read by admins" ON "cell_grouping_devices" USING (cell_grouping_is_admin());
-- Modify "Office IPs managed by admins" policy
ALTER POLICY "Office IPs managed by admins" ON "cell_grouping_office_ips" USING (cell_grouping_is_admin()) WITH CHECK (cell_grouping_is_admin());
-- Modify "Rules readable by processors and managers" policy
ALTER POLICY "Rules readable by processors and managers" ON "cell_grouping_rules" USING (cell_grouping_is_admin());
-- Modify "Runs read by admins" policy
ALTER POLICY "Runs read by admins" ON "cell_grouping_runs" USING (cell_grouping_is_admin());
-- Create "sp_is_sales_admin" function
CREATE FUNCTION "sp_is_sales_admin" () RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT sp_can('admin_sales'); $$;
-- Set comment to function: "sp_is_sales_admin"
COMMENT ON FUNCTION "sp_is_sales_admin" IS 'KAN-167: Administrator, or a role with admin_sales (sales): all leads, assigning, targets, plan approval, challenges, order validation.';
-- Modify "Own sales activities readable" policy
ALTER POLICY "Own sales activities readable" ON "sp_activities" USING ((owner_id = auth.uid()) OR sp_is_sales_admin());
-- Modify "Own activity reschedules readable" policy
ALTER POLICY "Own activity reschedules readable" ON "sp_activity_reschedules" USING ((owner_id = auth.uid()) OR sp_is_sales_admin());
-- Modify "Own challenges readable" policy
ALTER POLICY "Own challenges readable" ON "sp_challenges" USING ((owner_id = auth.uid()) OR sp_is_sales_admin());
-- Modify "Own goal plan events readable" policy
ALTER POLICY "Own goal plan events readable" ON "sp_goal_plan_events" USING ((owner_id = auth.uid()) OR sp_is_sales_admin());
-- Modify "Goal plans moved" policy
ALTER POLICY "Goal plans moved" ON "sp_goal_plans" USING ((owner_id = auth.uid()) OR sp_is_sales_admin()) WITH CHECK ((owner_id = auth.uid()) OR sp_is_sales_admin());
-- Modify "Own goal plans readable" policy
ALTER POLICY "Own goal plans readable" ON "sp_goal_plans" USING ((owner_id = auth.uid()) OR sp_is_sales_admin());
-- Modify "Own goals readable" policy
ALTER POLICY "Own goals readable" ON "sp_goals" USING ((owner_id = auth.uid()) OR sp_is_sales_admin());
-- Modify "Orders deleted while pending" policy
ALTER POLICY "Orders deleted while pending" ON "sp_orders" USING (sp_is_sales_admin() OR (sp_lead_owner_ok(owner_id) AND (validation = 'pending'::text)));
-- Modify "Own target history readable" policy
ALTER POLICY "Own target history readable" ON "sp_target_history" USING ((owner_id = auth.uid()) OR sp_is_sales_admin());
-- Modify "Own targets readable" policy
ALTER POLICY "Own targets readable" ON "sp_targets" USING ((owner_id = auth.uid()) OR sp_is_sales_admin());
-- Modify "Targets managed by admin" policy
ALTER POLICY "Targets managed by admin" ON "sp_targets" USING (sp_is_sales_admin()) WITH CHECK (sp_is_sales_admin());
-- Modify "cell_grouping_access_problem" function
CREATE OR REPLACE FUNCTION "cell_grouping_access_problem" ("p_device_key" text) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN 'NOT_SIGNED_IN';
  END IF;
  IF cell_grouping_is_admin() THEN
    RETURN NULL;
  END IF;
  IF NOT (current_user_has_any_permission('process_grading_reports', 'cell_grouping')
          OR current_user_has_any_permission('manage_grouping_rules', 'cell_grouping')) THEN
    RETURN 'NO_PERMISSION';
  END IF;
  IF NOT cell_grouping_request_from_office() THEN
    RETURN 'OFFICE_ONLY';
  END IF;
  IF cell_grouping_device_approval_on() AND NOT EXISTS (
    SELECT 1 FROM cell_grouping_devices WHERE key_hash = cell_grouping_key_hash(p_device_key) AND status = 'active'
  ) THEN
    RETURN 'DEVICE_NOT_APPROVED';
  END IF;
  RETURN NULL;
END;
$$;
-- Modify "cell_grouping_decide_device" function
CREATE OR REPLACE FUNCTION "cell_grouping_decide_device" ("p_id" uuid, "p_action" text, "p_name" text DEFAULT NULL::text, "p_asset_tag" text DEFAULT NULL::text, "p_mac_address" text DEFAULT NULL::text) RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  d cell_grouping_devices;
  me_email TEXT := (SELECT email FROM auth.users WHERE id = auth.uid());
BEGIN
  IF NOT cell_grouping_is_admin() THEN RAISE EXCEPTION 'Only administrators can approve or revoke devices.'; END IF;
  SELECT * INTO d FROM cell_grouping_devices WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Device not found.'; END IF;

  IF p_action = 'approve' AND d.status = 'pending' THEN
    UPDATE cell_grouping_devices SET
      status = 'active',
      name = COALESCE(NULLIF(left(trim(p_name), 120), ''), name),
      asset_tag = NULLIF(left(trim(COALESCE(p_asset_tag, '')), 60), ''),
      mac_address = NULLIF(upper(left(trim(COALESCE(p_mac_address, '')), 40)), ''),
      decided_by = auth.uid(), decided_by_email = me_email, decided_at = TIMEZONE('utc'::text, NOW())
    WHERE id = p_id;
  ELSIF p_action = 'reject' AND d.status = 'pending' THEN
    UPDATE cell_grouping_devices SET status = 'rejected', decided_by = auth.uid(), decided_by_email = me_email, decided_at = TIMEZONE('utc'::text, NOW())
    WHERE id = p_id;
  ELSIF p_action = 'revoke' AND d.status = 'active' THEN
    UPDATE cell_grouping_devices SET status = 'revoked', revoked_by = auth.uid(), revoked_by_email = me_email, revoked_at = TIMEZONE('utc'::text, NOW())
    WHERE id = p_id;
  ELSE
    RAISE EXCEPTION 'Cannot % a device that is %.', p_action, d.status;
  END IF;
  RETURN json_build_object('id', p_id, 'action', p_action);
END;
$$;
-- Modify "cell_grouping_office_status" function
CREATE OR REPLACE FUNCTION "cell_grouping_office_status" () RETURNS json LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT json_build_object(
    'configured', EXISTS (SELECT 1 FROM cell_grouping_office_ips),
    'from_office', cell_grouping_request_from_office(),
    'is_admin', cell_grouping_is_admin(),
    'client_ip', host(request_client_ip()),
    'ip_headers', CASE WHEN cell_grouping_is_admin() THEN (
      SELECT json_object_agg(key, value)
      FROM json_each_text(NULLIF(current_setting('request.headers', true), '')::json)
      WHERE key IN ('cf-connecting-ip', 'x-forwarded-for', 'x-real-ip', 'true-client-ip', 'x-client-ip')
    ) END
  );
$$;
-- Modify "cell_grouping_request_device" function
CREATE OR REPLACE FUNCTION "cell_grouping_request_device" ("p_device_key" text, "p_name" text, "p_user_agent" text DEFAULT NULL::text) RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  h TEXT := cell_grouping_key_hash(p_device_key);
  existing cell_grouping_devices;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first.'; END IF;
  IF NOT (cell_grouping_is_admin()
          OR current_user_has_any_permission('process_grading_reports', 'cell_grouping')
          OR current_user_has_any_permission('manage_grouping_rules', 'cell_grouping')) THEN
    RAISE EXCEPTION 'You do not have access to Group cells.';
  END IF;
  IF h IS NULL THEN RAISE EXCEPTION 'Invalid device key.'; END IF;
  IF length(trim(COALESCE(p_name, ''))) = 0 THEN RAISE EXCEPTION 'Give the device a name.'; END IF;

  SELECT * INTO existing FROM cell_grouping_devices WHERE key_hash = h;
  IF FOUND THEN
    -- a revoked/rejected key is never reused: the app makes a new key and asks again
    RETURN json_build_object('status', existing.status);
  END IF;

  INSERT INTO cell_grouping_devices (key_hash, name, user_agent, requested_by, requested_by_email)
  VALUES (h, left(trim(p_name), 120), left(p_user_agent, 300), auth.uid(), (SELECT email FROM auth.users WHERE id = auth.uid()));
  RETURN json_build_object('status', 'pending');
END;
$$;
-- Modify "cell_grouping_rerun_read_allowed" function
CREATE OR REPLACE FUNCTION "cell_grouping_rerun_read_allowed" ("p_object_name" text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT (cell_grouping_is_admin() OR current_user_has_any_permission('process_grading_reports', 'cell_grouping'))
     AND EXISTS (
       SELECT 1 FROM cell_grouping_runs r
       WHERE r.id::text = split_part(p_object_name, '/', 3)     -- path: yyyy/mm/<run id>/<kind>/<file>
         AND r.report_path = p_object_name
         AND cell_grouping_run_needs_rerun(r)
     );
$$;
-- Modify "sp_challenges_guard" function
CREATE OR REPLACE FUNCTION "sp_challenges_guard" () RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_admin boolean := sp_is_sales_admin();
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF pg_trigger_depth() = 1 AND OLD.raised AND NOT v_admin THEN
      RAISE EXCEPTION 'A challenge raised to the admin cannot be removed: mark it resolved.' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM sp_leads l WHERE l.id = NEW.lead_id AND l.owner_id = NEW.owner_id) THEN
    RAISE EXCEPTION 'A challenge can only be on the salesperson''s own lead.' USING ERRCODE = 'check_violation';
  END IF;
  NEW.detail := btrim(NEW.detail);
  IF TG_OP = 'INSERT' THEN
    NEW.admin_reply := NULL; NEW.replied_by := NULL; NEW.replied_at := NULL;
    NEW.status := 'open'; NEW.resolved_by := NULL; NEW.resolved_at := NULL;
    NEW.raised_at := CASE WHEN NEW.raised THEN timezone('utc'::text, now()) END;
    RETURN NEW;
  END IF;
  IF (NEW.owner_id, NEW.lead_id, NEW.created_at) IS DISTINCT FROM (OLD.owner_id, OLD.lead_id, OLD.created_at) THEN
    RAISE EXCEPTION 'The salesperson and lead of a challenge cannot be changed.' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.raised AND NOT NEW.raised THEN
    RAISE EXCEPTION 'A raised challenge stays raised.' USING ERRCODE = 'check_violation';
  END IF;
  NEW.raised_at := CASE WHEN NEW.raised AND NOT OLD.raised THEN timezone('utc'::text, now()) ELSE OLD.raised_at END;
  IF NEW.admin_reply IS DISTINCT FROM OLD.admin_reply THEN
    IF NOT v_admin THEN
      RAISE EXCEPTION 'Only the admin replies to a challenge.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    NEW.admin_reply := NULLIF(btrim(NEW.admin_reply), '');
    NEW.replied_by := auth.uid();
    NEW.replied_at := timezone('utc'::text, now());
  ELSE
    NEW.replied_by := OLD.replied_by;
    NEW.replied_at := OLD.replied_at;
  END IF;
  IF (NEW.kind, NEW.detail) IS DISTINCT FROM (OLD.kind, OLD.detail) AND (OLD.status = 'resolved' OR NEW.owner_id IS DISTINCT FROM auth.uid()) THEN
    RAISE EXCEPTION 'Only the salesperson changes an open challenge.' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.resolved_by := CASE WHEN NEW.status = 'resolved' THEN auth.uid() END;
    NEW.resolved_at := CASE WHEN NEW.status = 'resolved' THEN timezone('utc'::text, now()) END;
  ELSE
    NEW.resolved_by := OLD.resolved_by;
    NEW.resolved_at := OLD.resolved_at;
  END IF;
  NEW.updated_at := timezone('utc'::text, now());
  RETURN NEW;
END;
$$;
-- Modify "sp_goal_plans_guard" function
CREATE OR REPLACE FUNCTION "sp_goal_plans_guard" () RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_admin boolean := sp_is_sales_admin();
  v_owner boolean := NEW.owner_id = auth.uid();
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT sp_is_salesperson(NEW.owner_id) THEN
      RAISE EXCEPTION 'A goal plan can only belong to a salesperson.' USING ERRCODE = 'check_violation';
    END IF;
    NEW.status := 'draft';
    NEW.admin_comment := NULL;
    NEW.submitted_at := NULL;
    NEW.decided_by := NULL;
    NEW.decided_at := NULL;
    RETURN NEW;
  END IF;
  IF (NEW.owner_id, NEW.month, NEW.created_at) IS DISTINCT FROM (OLD.owner_id, OLD.month, OLD.created_at) THEN
    RAISE EXCEPTION 'The salesperson and month of a plan cannot be changed.' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status = 'submitted' AND OLD.status IN ('draft', 'sent_back') AND v_owner THEN
      IF NOT EXISTS (SELECT 1 FROM sp_goals g WHERE g.owner_id = NEW.owner_id AND g.month = NEW.month) THEN
        RAISE EXCEPTION 'Add at least one goal before submitting the plan.' USING ERRCODE = 'check_violation';
      END IF;
      NEW.submitted_at := timezone('utc'::text, now());
      NEW.admin_comment := OLD.admin_comment;
    ELSIF NEW.status = 'draft' AND OLD.status IN ('submitted', 'approved') AND v_owner THEN
      NULL; -- reopened: needs approval again
    ELSIF NEW.status IN ('approved', 'sent_back') AND OLD.status = 'submitted' AND v_admin THEN
      NEW.decided_by := auth.uid();
      NEW.decided_at := timezone('utc'::text, now());
      IF NEW.status = 'approved' THEN
        NEW.admin_comment := NULLIF(btrim(NEW.admin_comment), '');
      END IF;
    ELSE
      RAISE EXCEPTION 'A plan cannot go from % to % (the salesperson submits or reopens; the admin approves or sends back a submitted plan).', OLD.status, NEW.status USING ERRCODE = 'insufficient_privilege';
    END IF;
  ELSIF NEW.admin_comment IS DISTINCT FROM OLD.admin_comment AND NOT v_admin THEN
    RAISE EXCEPTION 'Only the admin comments on a plan.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT v_admin THEN
    NEW.decided_by := OLD.decided_by;
    NEW.decided_at := OLD.decided_at;
  END IF;
  NEW.updated_at := timezone('utc'::text, now());
  RETURN NEW;
END;
$$;
-- Modify "sp_lead_owner_ok" function
CREATE OR REPLACE FUNCTION "sp_lead_owner_ok" ("p_owner" uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT sp_is_sales_admin() OR (p_owner = auth.uid() AND sp_can('use_price_calculator')); $$;
-- Modify "sp_orders_guard" function
CREATE OR REPLACE FUNCTION "sp_orders_guard" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.lead_id, NEW.owner_id, NEW.list_value, NEW.kwh, NEW.is_repeat, NEW.created_by, NEW.created_at)
     IS DISTINCT FROM (OLD.lead_id, OLD.owner_id, OLD.list_value, OLD.kwh, OLD.is_repeat, OLD.created_by, OLD.created_at) THEN
    RAISE EXCEPTION 'The lead, salesperson, packs and kWh of an order cannot be changed. Delete the order and place it again.' USING ERRCODE = 'check_violation';
  END IF;
  IF (NEW.validation, NEW.validation_note) IS DISTINCT FROM (OLD.validation, OLD.validation_note) THEN
    IF NOT sp_is_sales_admin() THEN
      RAISE EXCEPTION 'Only the admin validates an order value.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    NEW.validated_by := CASE WHEN NEW.validation = 'pending' THEN NULL ELSE auth.uid() END;
    NEW.validated_at := CASE WHEN NEW.validation = 'pending' THEN NULL ELSE timezone('utc'::text, now()) END;
  ELSIF NEW.value_excl_gst IS DISTINCT FROM OLD.value_excl_gst AND NOT sp_is_sales_admin() THEN
    -- a salesperson changed the value: the admin looks again
    NEW.validation := 'pending';
    NEW.validation_note := NULL;
    NEW.validated_by := NULL;
    NEW.validated_at := NULL;
  ELSE
    NEW.validated_by := OLD.validated_by;
    NEW.validated_at := OLD.validated_at;
  END IF;
  NEW.updated_at := timezone('utc'::text, now());
  RETURN NEW;
END;
$$;
-- Modify "sp_salespeople" function
CREATE OR REPLACE FUNCTION "sp_salespeople" () RETURNS TABLE ("user_id" uuid, "name" text) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT u.id, COALESCE(NULLIF(u.raw_user_meta_data->>'full_name', ''), u.email, u.id::text)
  FROM auth.users u
 WHERE sp_is_sales_admin() AND sp_is_salesperson(u.id)
 ORDER BY 2;
$$;
-- Create "vs_is_service_admin" function
CREATE FUNCTION "vs_is_service_admin" () RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT vehicle_service_can('admin_service'); $$;
-- Set comment to function: "vs_is_service_admin"
COMMENT ON FUNCTION "vs_is_service_admin" IS 'KAN-167: Administrator, or a role with admin_service (vehicle_service): reopen, move back a phase, close without delivery.';
-- Modify "vs_close_job_card" function
CREATE OR REPLACE FUNCTION "vs_close_job_card" ("p_job_card" uuid, "p_reason" text DEFAULT NULL::text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  current_status TEXT;
  delivered TIMESTAMPTZ;
  why TEXT := NULLIF(btrim(p_reason), '');
  unexplained INTEGER;
BEGIN
  IF NOT vehicle_service_can('record_job_charges') THEN
    RAISE EXCEPTION 'You are not allowed to close job cards';
  END IF;
  SELECT status, delivered_at INTO current_status, delivered FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF current_status IS NULL THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF current_status <> 'completed' THEN RAISE EXCEPTION 'Only a completed job card can be closed (it is %)', current_status; END IF;
  -- KAN-113: closed only after delivery; an administrator may close without one, with a reason.
  IF delivered IS NULL THEN
    IF NOT vs_is_service_admin() THEN
      RAISE EXCEPTION 'Record the delivery before closing the job card';
    END IF;
    IF why IS NULL THEN
      RAISE EXCEPTION 'Give the reason for closing without a delivery';
    END IF;
  ELSE
    why := NULL;
  END IF;
  PERFORM vs_refresh_job_card_deviations(p_job_card);
  SELECT count(*) INTO unexplained FROM vs_job_card_deviations WHERE job_card_id = p_job_card AND reason_id IS NULL;
  IF unexplained > 0 THEN
    RAISE EXCEPTION 'Give a reason for every deviation before closing (% without a reason)', unexplained;
  END IF;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards SET status = 'closed', closed_at = timezone('utc', now()), closed_by = auth.uid(),
         closed_without_delivery_reason = why
    WHERE id = p_job_card;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;
-- Modify "vs_reopen_job_card" function
CREATE OR REPLACE FUNCTION "vs_reopen_job_card" ("p_job_card" uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  current_status TEXT;
  new_status TEXT;
BEGIN
  IF NOT vs_is_service_admin() THEN
    RAISE EXCEPTION 'Only an administrator or a service admin can reopen a job card';
  END IF;
  SELECT status INTO current_status FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF current_status IS NULL THEN RAISE EXCEPTION 'Job card not found'; END IF;
  new_status := CASE current_status WHEN 'closed' THEN 'completed' WHEN 'completed' THEN 'open' END;
  IF new_status IS NULL THEN RAISE EXCEPTION 'The job card is already open'; END IF;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  IF new_status = 'completed' THEN
    UPDATE vs_job_cards SET status = 'completed', closed_at = NULL, closed_by = NULL, closed_without_delivery_reason = NULL WHERE id = p_job_card;
  ELSE
    UPDATE vs_job_cards SET status = 'open', completed_at = NULL, completed_by = NULL WHERE id = p_job_card;
  END IF;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
  RETURN new_status;
END;
$$;
-- Modify "vs_set_job_card_phase" function
CREATE OR REPLACE FUNCTION "vs_set_job_card_phase" ("p_job_card" uuid, "p_phase" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  phases TEXT[];
  card vs_job_cards%ROWTYPE;
  cur INTEGER;
  target INTEGER;
  n INTEGER;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to change the phase of job cards';
  END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF card.status <> 'open' THEN RAISE EXCEPTION 'The phase can only change while the job card is open'; END IF;
  SELECT t.phases INTO phases FROM vs_service_types t WHERE t.id = card.service_type_id;
  cur := array_position(phases, card.phase);
  target := array_position(phases, p_phase);
  IF target IS NULL THEN RAISE EXCEPTION 'This service type does not use the % phase', p_phase; END IF;
  IF cur IS NULL THEN RAISE EXCEPTION 'The job card is in a phase its service type no longer uses'; END IF;
  IF target = cur - 1 THEN
    IF NOT vs_is_service_admin() THEN
      RAISE EXCEPTION 'Only an administrator or a service admin can move a job card back a phase';
    END IF;
  ELSIF target = cur + 1 THEN
    IF card.phase = 'inspection' THEN
      SELECT count(*) INTO n FROM vs_job_card_problems WHERE job_card_id = p_job_card;
      IF n = 0 THEN RAISE EXCEPTION 'Add at least one problem first'; END IF;
      -- KAN-113: the problem type gives the estimate, checklist, comeback matching and skill data.
      SELECT count(*) INTO n FROM vs_job_card_problems WHERE job_card_id = p_job_card AND problem_type_id IS NULL;
      IF n > 0 THEN RAISE EXCEPTION 'Give every problem a problem type first (% without a type)', n; END IF;
      SELECT count(*) INTO n FROM vs_job_card_checks WHERE job_card_id = p_job_card AND result IS NULL;
      IF n > 0 THEN RAISE EXCEPTION 'Answer every check first (% not answered)', n; END IF;
    ELSIF card.phase = 'quotation' THEN
      RAISE EXCEPTION 'Confirm the customer''s approval and the firm promise on the Quotation tab';
    END IF;
    IF p_phase = 'in_service' THEN
      n := vs_job_card_not_ready(p_job_card);
      IF n > 0 THEN
        RAISE EXCEPTION 'Not ready to start: % problem(s) still wait for spares, outsourced work or the customer''s decision', n;
      END IF;
    END IF;
  ELSE
    RAISE EXCEPTION 'Move one phase at a time';
  END IF;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards SET phase = p_phase WHERE id = p_job_card;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;

-- Signed-in users only (Atlas does not track GRANT / REVOKE here).
REVOKE ALL ON FUNCTION vs_is_service_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_is_service_admin() TO authenticated, service_role;
REVOKE ALL ON FUNCTION sp_is_sales_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sp_is_sales_admin() TO authenticated, service_role;
REVOKE ALL ON FUNCTION cell_grouping_is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION cell_grouping_is_admin() TO authenticated, service_role;

-- The new permissions, so Admin Studio lists them; the admin ticks them for other roles.
INSERT INTO role_permissions (role, permission, resource, description)
SELECT v.role, v.permission, v.resource, v.description
  FROM (VALUES
    ('admin', 'admin_service',      'vehicle_service', 'Service admin: reopen, move back a phase, close without delivery'),
    ('admin', 'admin_sales',        'sales',           'Sales admin: all leads, assigning, targets, plan approval, challenges, orders'),
    ('admin', 'admin_cell_grading', 'cell_grouping',   'Cell grading admin: grading history, NA page, devices, office network'),
    ('admin', 'use_job_optimizer',  'jobs',            'Use Pack manufacturing (Job Optimizer)'),
    ('creator',  'use_job_optimizer', 'jobs',          'Use Pack manufacturing (Job Optimizer)'),
    ('verifier', 'use_job_optimizer', 'jobs',          'Use Pack manufacturing (Job Optimizer)')
  ) AS v (role, permission, resource, description)
  JOIN role_catalog rc ON rc.role = v.role
ON CONFLICT (role, permission, resource) DO NOTHING;

-- Grading run files (Supabase storage, not tracked by Atlas; also in storage-setup.sql).
DO $$
BEGIN
  IF to_regclass('storage.objects') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Run files read by admins" ON storage.objects;
    CREATE POLICY "Run files read by admins" ON storage.objects
      AS PERMISSIVE FOR SELECT TO authenticated
      USING ((bucket_id = 'cell-grouping-runs'::text) AND public.cell_grouping_is_admin());
  END IF;
END $$;
