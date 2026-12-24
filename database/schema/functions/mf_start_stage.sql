-- atlas:import mf_can.sql
-- atlas:import ../tables/mf_stage_logs.sql

-- create "mf_start_stage" function
CREATE FUNCTION "mf_start_stage" ("p_pack" uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_pack mf_packs%ROWTYPE;
  v_log uuid;
BEGIN
  IF NOT mf_can('record_production') THEN
    RAISE EXCEPTION 'Only the production team records stages.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO v_pack FROM mf_packs WHERE id = p_pack FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pack not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_pack.status NOT IN ('in_line', 'dismantling') THEN
    RAISE EXCEPTION 'This pack is no longer on the line.' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM mf_stage_logs WHERE pack_id = p_pack AND ended_at IS NULL) THEN
    RAISE EXCEPTION 'This pack is already started at its stage.' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO mf_stage_logs (pack_id, stage_id) VALUES (p_pack, v_pack.stage_id) RETURNING id INTO v_log;
  RETURN v_log;
END;
$$;
-- set comment to function: "mf_start_stage"
COMMENT ON FUNCTION "mf_start_stage" IS 'KAN-231 production team: start the pack at the stage it waits at.';
