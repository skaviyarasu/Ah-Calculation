-- atlas:import vehicle_service_can.sql
-- atlas:import vs_my_technician_id.sql
-- atlas:import ../tables/vs_job_card_checks.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create "vs_finish_my_action" function
CREATE FUNCTION "vs_finish_my_action" ("p_check" uuid, "p_done" boolean, "p_notes" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  me uuid := vs_my_technician_id();
  card vs_job_cards%ROWTYPE;
  chk vs_job_card_checks%ROWTYPE;
BEGIN
  IF NOT vehicle_service_can('record_own_work') THEN
    RAISE EXCEPTION 'You are not allowed to record work';
  END IF;
  SELECT * INTO chk FROM vs_job_card_checks WHERE id = p_check FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Check not found'; END IF;
  IF chk.result IS DISTINCT FROM 'action_pending' THEN RAISE EXCEPTION 'This action is not in progress'; END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = chk.job_card_id;
  IF me IS NULL OR (chk.technician_id IS DISTINCT FROM me AND card.inspection_technician_id IS DISTINCT FROM me) THEN
    RAISE EXCEPTION 'This action was started by someone else; ask your service advisor';
  END IF;
  IF card.status <> 'open' THEN RAISE EXCEPTION 'The job card is no longer open'; END IF;
  IF p_done IS NULL THEN RAISE EXCEPTION 'Say whether the action is done'; END IF;
  IF NOT p_done AND NULLIF(btrim(p_notes), '') IS NULL THEN RAISE EXCEPTION 'Type why the action could not be done'; END IF;
  UPDATE vs_job_card_checks
     SET result = CASE WHEN p_done THEN 'action_done' ELSE 'not_ok' END,
         notes = COALESCE(NULLIF(btrim(p_notes), ''), notes)
   WHERE id = p_check;
END;
$$;
-- set comment to function: "vs_finish_my_action"
COMMENT ON FUNCTION "vs_finish_my_action" IS 'A technician finishes a check action they started (e.g. charging), also after the inspection: done, or could not be done with a reason (KAN-125).';
