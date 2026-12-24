-- atlas:import mf_can.sql
-- atlas:import mf_next_stage.sql
-- atlas:import ../tables/mf_stage_logs.sql

-- create "mf_finish_stage" function
CREATE FUNCTION "mf_finish_stage" ("p_pack" uuid, "p_note" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_pack mf_packs%ROWTYPE;
  v_next uuid;
  v_now timestamptz := timezone('utc'::text, now());
BEGIN
  IF NOT mf_can('record_production') THEN
    RAISE EXCEPTION 'Only the production team records stages.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO v_pack FROM mf_packs WHERE id = p_pack FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pack not found.' USING ERRCODE = 'no_data_found';
  END IF;
  UPDATE mf_stage_logs SET ended_at = v_now, ended_by = auth.uid(), note = NULLIF(btrim(p_note), '')
   WHERE pack_id = p_pack AND ended_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Start the stage first.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_pack.status = 'dismantling' THEN
    UPDATE mf_packs SET status = 'dismantled', stage_id = NULL, updated_at = v_now WHERE id = p_pack;
    RETURN;
  END IF;
  v_next := mf_next_stage(v_pack.stage_id);
  IF v_next IS NOT NULL THEN
    UPDATE mf_packs SET stage_id = v_next, updated_at = v_now WHERE id = p_pack;
    RETURN;
  END IF;
  UPDATE mf_packs SET status = 'done', stage_id = NULL, done_at = v_now, updated_at = v_now WHERE id = p_pack;
  UPDATE mf_work_orders SET status = 'done', done_at = v_now, updated_at = v_now
   WHERE id = v_pack.work_order_id AND status = 'open'
     AND NOT EXISTS (SELECT 1 FROM mf_packs WHERE work_order_id = v_pack.work_order_id AND status = 'in_line');
END;
$$;
-- set comment to function: "mf_finish_stage"
COMMENT ON FUNCTION "mf_finish_stage" IS 'KAN-231 production team: finish the running stage; the pack moves to the next stage, after packing it is done (the work order is done when no pack is left on the line); a dismantling pack becomes dismantled.';
