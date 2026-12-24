-- atlas:import mf_can.sql
-- atlas:import mf_pack_number.sql
-- atlas:import ../tables/mf_stage_logs.sql

-- create "mf_fail_ageing" function
CREATE FUNCTION "mf_fail_ageing" ("p_pack" uuid, "p_reason" text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_pack mf_packs%ROWTYPE;
  v_now timestamptz := timezone('utc'::text, now());
  v_new uuid;
BEGIN
  IF NOT mf_can('record_production') THEN
    RAISE EXCEPTION 'Only the production team records stages.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_reason IS NULL OR length(btrim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'Say why the pack failed (for example the Ah measured).' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM 1 FROM mf_work_orders w JOIN mf_packs p ON p.work_order_id = w.id WHERE p.id = p_pack FOR UPDATE OF w;
  SELECT * INTO v_pack FROM mf_packs WHERE id = p_pack FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pack not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_pack.status <> 'in_line' OR NOT EXISTS (SELECT 1 FROM mf_stages WHERE id = v_pack.stage_id AND code = 'ageing') THEN
    RAISE EXCEPTION 'Only a pack in the ageing test can fail it.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE mf_stage_logs SET ended_at = v_now, ended_by = auth.uid(), note = left('Failed: ' || btrim(p_reason), 500)
   WHERE pack_id = p_pack AND ended_at IS NULL;
  UPDATE mf_packs SET status = 'dismantling', stage_id = (SELECT id FROM mf_stages WHERE code = 'dismantling'),
         failed_reason = btrim(p_reason), updated_at = v_now
   WHERE id = p_pack;
  INSERT INTO mf_packs (number, work_order_id, line_id, stage_id, kwh, replaces_pack_id)
  VALUES (mf_pack_number(v_pack.work_order_id), v_pack.work_order_id, v_pack.line_id,
          (SELECT id FROM mf_stages WHERE on_line ORDER BY seq LIMIT 1), v_pack.kwh, p_pack)
  RETURNING id INTO v_new;
  RETURN v_new;
END;
$$;
-- set comment to function: "mf_fail_ageing"
COMMENT ON FUNCTION "mf_fail_ageing" IS 'KAN-231 production team: a pack below the pass mark in the ageing test goes to dismantling with the reason, and the work order gets a replacement pack at the first stage (BR-LVL-004).';
