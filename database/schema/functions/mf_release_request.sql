-- atlas:import mf_can.sql
-- atlas:import mf_create_work_order.sql
-- atlas:import mt_short_text.sql
-- atlas:import ../tables/mf_request_lines.sql

-- create "mf_release_request" function
CREATE FUNCTION "mf_release_request" ("p_request" uuid, "p_promised" date, "p_reason" text DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_request mf_requests%ROWTYPE;
  v_lines jsonb;
  v_short text;
  v_order uuid;
BEGIN
  IF NOT mf_can('manage_work_orders') THEN
    RAISE EXCEPTION 'Only the production planner or production admin releases work orders.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- always in this order: the battery stock (sales may cancel the order now), then the materials (two releases cannot take the same)
  PERFORM pg_advisory_xact_lock(hashtext('sm_stock'));
  PERFORM pg_advisory_xact_lock(hashtext('mt_stock'));
  SELECT * INTO v_request FROM mf_requests WHERE id = p_request FOR UPDATE;
  IF NOT FOUND OR v_request.status <> 'open' THEN
    RAISE EXCEPTION 'This request is no longer open.' USING ERRCODE = 'check_violation';
  END IF;
  SELECT jsonb_agg(jsonb_build_object('pack_model_id', pack_model_id, 'quantity', quantity)) INTO v_lines FROM mf_request_lines WHERE request_id = p_request;
  v_short := mt_short_text(v_lines);
  IF v_short IS NOT NULL AND COALESCE(length(btrim(p_reason)), 0) = 0 THEN
    RAISE EXCEPTION 'Material is short: %. Wait for it, or say why you release now.', v_short USING ERRCODE = 'check_violation';
  END IF;
  v_order := mf_create_work_order(v_request.kind, v_request.customer_name, v_request.customer_phone, p_promised, v_request.note, v_lines);
  UPDATE mf_requests SET status = 'released', work_order_id = v_order, ended_at = now(), ended_by = auth.uid(),
         short_reason = CASE WHEN v_short IS NOT NULL THEN btrim(p_reason) END
   WHERE id = p_request;
  RETURN v_order;
END;
$$;
-- set comment to function: "mf_release_request"
COMMENT ON FUNCTION "mf_release_request" IS 'Production planner or admin: release a request as a work order (one pack per battery, materials reserved). When material is short a reason is needed and kept.';
