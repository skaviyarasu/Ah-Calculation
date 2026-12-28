-- atlas:import mf_can.sql
-- atlas:import ../tables/mf_stage_logs.sql

-- create "mf_cancel_work_order" function
CREATE FUNCTION "mf_cancel_work_order" ("p_work_order" uuid, "p_reason" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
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
