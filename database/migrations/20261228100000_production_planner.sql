-- KAN-255: Production planner role. A separate role creates, changes and cancels work orders (new permission
-- manage_work_orders on resource production) without starting or finishing packs on the line, stage time budgets or
-- time corrections. The production admin (admin_production) still counts as manage_work_orders.
-- Reading the production pages moves to mf_can('view_production') = record_production, manage_work_orders or
-- admin_production. Starting / finishing packs still needs record_production.

-- modify "mf_can" function
CREATE OR REPLACE FUNCTION "mf_can" ("p_permission" text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT is_current_user_admin() OR current_user_has_any_permission(p_permission, 'production') OR (p_permission IN ('record_production', 'manage_work_orders', 'view_production') AND current_user_has_any_permission('admin_production', 'production')) OR (p_permission = 'view_production' AND (current_user_has_any_permission('record_production', 'production') OR current_user_has_any_permission('manage_work_orders', 'production'))); $$;
-- set comment to function: "mf_can"
COMMENT ON FUNCTION "mf_can" IS 'KAN-231, KAN-255: Administrator, or a role with the permission on resource production. admin_production also counts as record_production and manage_work_orders; view_production (read the production pages) = record_production, manage_work_orders or admin_production.';

-- modify "mf_create_work_order" function
CREATE OR REPLACE FUNCTION "mf_create_work_order" ("p_kind" text, "p_customer" text, "p_phone" text, "p_promised" date, "p_note" text, "p_lines" jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_year text := to_char(timezone('Asia/Kolkata', now()), 'YYYY');
  v_n integer;
  v_id uuid;
  v_first uuid;
  v_line jsonb;
  v_model sp_packs%ROWTYPE;
  v_qty integer;
  v_line_id uuid;
BEGIN
  IF NOT mf_can('manage_work_orders') THEN
    RAISE EXCEPTION 'Only the production planner or production admin creates work orders.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'Add at least one battery.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_promised IS NULL OR p_promised < (timezone('Asia/Kolkata', now()))::date THEN
    RAISE EXCEPTION 'The promised date cannot be in the past.' USING ERRCODE = 'check_violation';
  END IF;
  SELECT id INTO v_first FROM mf_stages WHERE on_line ORDER BY seq LIMIT 1;
  PERFORM pg_advisory_xact_lock(hashtext('mf_work_order_number'));
  SELECT COALESCE(max(substring(number FROM 9)::integer), 0) + 1 INTO v_n FROM mf_work_orders WHERE number LIKE 'WO-' || v_year || '-%';
  INSERT INTO mf_work_orders (number, kind, customer_name, customer_phone, promised_on, original_promised_on, note)
  VALUES ('WO-' || v_year || '-' || lpad(v_n::text, GREATEST(4, length(v_n::text)), '0'), p_kind, NULLIF(btrim(p_customer), ''),
          NULLIF(regexp_replace(COALESCE(p_phone, ''), '[\s-]', '', 'g'), ''), p_promised, p_promised, NULLIF(btrim(p_note), ''))
  RETURNING id INTO v_id;
  FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    SELECT * INTO v_model FROM sp_packs WHERE id = (v_line->>'pack_model_id')::uuid AND active;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Choose each battery from the pack list.' USING ERRCODE = 'check_violation';
    END IF;
    v_qty := (v_line->>'quantity')::integer;
    INSERT INTO mf_work_order_lines (work_order_id, pack_model_id, chemistry, voltage_v, capacity_ah, quantity)
    VALUES (v_id, v_model.id, v_model.chemistry, v_model.voltage_v, v_model.capacity_ah, v_qty)
    RETURNING id INTO v_line_id;
    FOR i IN 1..v_qty LOOP
      INSERT INTO mf_packs (number, work_order_id, line_id, stage_id, kwh)
      VALUES (mf_pack_number(v_id), v_id, v_line_id, v_first, round(v_model.voltage_v * v_model.capacity_ah / 1000, 3));
    END LOOP;
  END LOOP;
  IF (SELECT count(*) FROM mf_packs WHERE work_order_id = v_id) > 500 THEN
    RAISE EXCEPTION 'A work order holds at most 500 batteries.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN v_id;
END;
$$;
-- set comment to function: "mf_create_work_order"
COMMENT ON FUNCTION "mf_create_work_order" IS 'KAN-231, KAN-255 production planner or admin (manage_work_orders): new work order (customer or stock, promised date, lines [{pack_model_id, quantity}] from the pack list); one pack per battery released to the first line stage.';

-- modify "mf_update_work_order" function
CREATE OR REPLACE FUNCTION "mf_update_work_order" ("p_work_order" uuid, "p_customer" text, "p_phone" text, "p_promised" date, "p_note" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT mf_can('manage_work_orders') THEN
    RAISE EXCEPTION 'Only the production planner or production admin changes work orders.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_promised IS NULL THEN
    RAISE EXCEPTION 'Give the promised date.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE mf_work_orders
     SET customer_name = NULLIF(btrim(p_customer), ''),
         customer_phone = NULLIF(regexp_replace(COALESCE(p_phone, ''), '[\s-]', '', 'g'), ''),
         promised_on = p_promised,
         note = NULLIF(btrim(p_note), ''),
         updated_at = timezone('utc'::text, now())
   WHERE id = p_work_order AND status = 'open';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only an open work order can be changed.' USING ERRCODE = 'check_violation';
  END IF;
END;
$$;
-- set comment to function: "mf_update_work_order"
COMMENT ON FUNCTION "mf_update_work_order" IS 'KAN-231, KAN-255 production planner or admin (manage_work_orders): change customer, phone, promised date or note of an open work order; the original promised date stays for on-time.';

-- modify "mf_cancel_work_order" function
CREATE OR REPLACE FUNCTION "mf_cancel_work_order" ("p_work_order" uuid, "p_reason" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_now timestamptz := timezone('utc'::text, now());
BEGIN
  IF NOT mf_can('manage_work_orders') THEN
    RAISE EXCEPTION 'Only the production planner or production admin cancels work orders.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_reason IS NULL OR length(btrim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'Say why the work order is cancelled.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE mf_work_orders SET status = 'cancelled', cancel_reason = btrim(p_reason), updated_at = v_now
   WHERE id = p_work_order AND status = 'open';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only an open work order can be cancelled.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE mf_stage_logs l SET ended_at = v_now, ended_by = auth.uid(), note = 'Work order cancelled'
    FROM mf_packs p
   WHERE l.pack_id = p.id AND p.work_order_id = p_work_order AND p.status = 'in_line' AND l.ended_at IS NULL;
  UPDATE mf_packs SET status = 'cancelled', stage_id = NULL, updated_at = v_now
   WHERE work_order_id = p_work_order AND status = 'in_line';
END;
$$;
-- set comment to function: "mf_cancel_work_order"
COMMENT ON FUNCTION "mf_cancel_work_order" IS 'KAN-231, KAN-255 production planner or admin (manage_work_orders): cancel an open work order with a reason; its packs on the line are taken off (packs being dismantled stay).';

-- modify "mf_team_names" function
CREATE OR REPLACE FUNCTION "mf_team_names" () RETURNS TABLE ("user_id" uuid, "name" text) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT u.id, COALESCE(NULLIF(u.raw_user_meta_data->>'full_name', ''), u.email, u.id::text)
  FROM auth.users u
 WHERE mf_can('view_production') AND EXISTS (SELECT 1 FROM mf_stage_logs l WHERE l.started_by = u.id OR l.ended_by = u.id)
 ORDER BY 2;
$$;
-- set comment to function: "mf_team_names"
COMMENT ON FUNCTION "mf_team_names" IS 'KAN-231: names of the people who started or finished stages, for the production team.';

-- modify "Price packs readable by production" policy
ALTER POLICY "Price packs readable by production" ON "sp_packs" USING (mf_can('view_production'::text));

-- modify "Production packs readable" policy
ALTER POLICY "Production packs readable" ON "mf_packs" USING (mf_can('view_production'::text));

-- modify "Production stage logs readable" policy
ALTER POLICY "Production stage logs readable" ON "mf_stage_logs" USING (mf_can('view_production'::text));

-- modify "Production stages readable" policy
ALTER POLICY "Production stages readable" ON "mf_stages" USING (mf_can('view_production'::text));

-- modify "Production work order lines readable" policy
ALTER POLICY "Production work order lines readable" ON "mf_work_order_lines" USING (mf_can('view_production'::text));

-- modify "Production work orders readable" policy
ALTER POLICY "Production work orders readable" ON "mf_work_orders" USING (mf_can('view_production'::text));

-- modify "Shop calendars readable by production" policy
ALTER POLICY "Shop calendars readable by production" ON "vs_shop_calendars" USING (mf_can('view_production'::text));

-- modify "Shop holidays readable by production" policy
ALTER POLICY "Shop holidays readable by production" ON "vs_shop_holidays" USING (mf_can('view_production'::text));

-- modify "Shop hours readable by production" policy
ALTER POLICY "Shop hours readable by production" ON "vs_shop_hours" USING (mf_can('view_production'::text));

-- The Production planner role and the new permission, so Admin Studio lists them.
INSERT INTO role_catalog (role, label, description)
VALUES ('production_planner', 'Production planner', 'Creates, changes and cancels production work orders (customer, promised date, batteries) and sees the production line, output, bottleneck and times. Does not start or finish packs.')
ON CONFLICT (role) DO NOTHING;
INSERT INTO role_permissions (role, permission, resource, description)
SELECT v.role, v.permission, v.resource, v.description
  FROM (VALUES
    ('production_planner', 'manage_work_orders', 'production', 'Create, change and cancel production work orders; see the production pages'),
    ('admin',              'manage_work_orders', 'production', 'Create, change and cancel production work orders; see the production pages')
  ) AS v (role, permission, resource, description)
  JOIN role_catalog rc ON rc.role = v.role
ON CONFLICT (role, permission, resource) DO NOTHING;
