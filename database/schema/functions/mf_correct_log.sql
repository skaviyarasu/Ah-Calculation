-- atlas:import mf_can.sql
-- atlas:import ../tables/mf_stage_logs.sql

-- create "mf_correct_log" function
CREATE FUNCTION "mf_correct_log" ("p_log" uuid, "p_started" timestamptz, "p_ended" timestamptz) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_log mf_stage_logs%ROWTYPE;
BEGIN
  IF NOT mf_can('admin_production') THEN
    RAISE EXCEPTION 'Only the production admin corrects stage times.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO v_log FROM mf_stage_logs WHERE id = p_log FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Stage time not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF p_started IS NULL OR p_started > now() OR p_ended > now() THEN
    RAISE EXCEPTION 'Times cannot be in the future.' USING ERRCODE = 'check_violation';
  END IF;
  IF (v_log.ended_at IS NULL) <> (p_ended IS NULL) THEN
    RAISE EXCEPTION 'Finish a running stage on the line, not here.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_ended < p_started THEN
    RAISE EXCEPTION 'The finish must be after the start.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE mf_stage_logs SET started_at = p_started, ended_at = p_ended WHERE id = p_log;
END;
$$;
-- set comment to function: "mf_correct_log"
COMMENT ON FUNCTION "mf_correct_log" IS 'KAN-231 production admin: correct the start and finish of a stage time (a forgotten tap).';
