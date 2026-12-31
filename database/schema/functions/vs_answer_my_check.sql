-- atlas:import vehicle_service_can.sql
-- atlas:import vs_my_technician_id.sql
-- atlas:import vs_inspection_stage_of.sql
-- atlas:import ../tables/vs_job_card_checks.sql
-- atlas:import ../tables/vs_job_card_stage_logs.sql

-- create "vs_answer_my_check" function
CREATE FUNCTION "vs_answer_my_check" ("p_check" uuid, "p_result" text, "p_notes" text, "p_photo" text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  me uuid := vs_my_technician_id();
  card vs_job_cards%ROWTYPE;
  chk vs_job_card_checks%ROWTYPE;
BEGIN
  IF NOT (vehicle_service_can('record_own_work') OR vehicle_service_can('manage_job_cards')) THEN
    RAISE EXCEPTION 'You are not allowed to record work';
  END IF;
  SELECT * INTO chk FROM vs_job_card_checks WHERE id = p_check FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Check not found'; END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = chk.job_card_id;
  IF me IS NULL OR card.inspection_technician_id IS DISTINCT FROM me THEN RAISE EXCEPTION 'This inspection is not assigned to you'; END IF;
  IF card.status <> 'open' OR card.phase <> 'inspection' THEN RAISE EXCEPTION 'The job card is no longer in Inspection'; END IF;
  IF card.inspection_done_at IS NOT NULL THEN RAISE EXCEPTION 'The inspection is already finished'; END IF;
  IF NOT EXISTS (SELECT 1 FROM vs_job_card_stage_logs l WHERE l.job_card_id = card.id AND l.problem_id IS NULL AND l.technician_id = me
                  AND l.ended_at IS NULL AND l.stage_id = vs_inspection_stage_of(card.id)) THEN
    RAISE EXCEPTION 'Start the inspection first';
  END IF;
  IF chk.answer_format = 'yes_no' AND p_result IS NOT NULL AND p_result NOT IN ('ok', 'not_ok', 'na') THEN RAISE EXCEPTION 'Choose Yes, No or Not applicable'; END IF;
  IF p_result = 'not_ok' AND chk.photo_when_not_ok AND COALESCE(p_photo, chk.photo_path) IS NULL THEN RAISE EXCEPTION 'Add a photo of the problem'; END IF;
  IF chk.action_label IS NULL THEN
    IF p_result IS NOT NULL AND p_result NOT IN ('ok', 'not_ok', 'na') THEN RAISE EXCEPTION 'Choose OK, Not OK or Not applicable'; END IF;
    IF p_result = 'not_ok' AND NULLIF(btrim(p_notes), '') IS NULL THEN RAISE EXCEPTION 'Type what is wrong'; END IF;
  ELSE
    -- KAN-125: a check with an action (e.g. charge the battery).
    IF p_result IS NOT NULL AND p_result NOT IN ('ok', 'action_pending', 'action_done', 'not_ok', 'na') THEN
      RAISE EXCEPTION 'Choose OK, Action started, Action done, Couldn''t do it or Not applicable';
    END IF;
    IF p_result = 'not_ok' AND NULLIF(btrim(p_notes), '') IS NULL THEN RAISE EXCEPTION 'Type why the action could not be done'; END IF;
  END IF;
  UPDATE vs_job_card_checks SET result = p_result, notes = NULLIF(btrim(p_notes), ''), photo_path = COALESCE(p_photo, photo_path) WHERE id = p_check;
END;
$$;
-- set comment to function: "vs_answer_my_check"
COMMENT ON FUNCTION "vs_answer_my_check" IS 'A technician records a check of the inspection assigned to them, while it runs (KAN-110).';
