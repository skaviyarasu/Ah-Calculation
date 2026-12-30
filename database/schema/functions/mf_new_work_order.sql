-- atlas:import mf_can.sql
-- atlas:import mf_add_request.sql
-- atlas:import mf_release_request.sql

-- create "mf_new_work_order" function
CREATE FUNCTION "mf_new_work_order" ("p_kind" text, "p_customer" text, "p_phone" text, "p_promised" date, "p_note" text, "p_lines" jsonb, "p_release" boolean DEFAULT true, "p_reason" text DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_request uuid;
BEGIN
  IF NOT mf_can('manage_work_orders') THEN
    RAISE EXCEPTION 'Only the production planner or production admin creates work orders.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- the locks of mf_release_request, before the request number
  PERFORM pg_advisory_xact_lock(hashtext('sm_stock'));
  PERFORM pg_advisory_xact_lock(hashtext('mt_stock'));
  v_request := mf_add_request(p_kind, p_customer, p_phone, p_promised, p_note, p_lines, NULL);
  IF NOT p_release THEN
    RETURN NULL;
  END IF;
  RETURN mf_release_request(v_request, p_promised, p_reason);
END;
$$;
-- set comment to function: "mf_new_work_order"
COMMENT ON FUNCTION "mf_new_work_order" IS 'Production planner or admin: a work order of their own, checked against the materials and released at once (returns the work order), or kept as a request waiting for material (returns null).';
