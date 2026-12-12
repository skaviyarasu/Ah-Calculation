-- atlas:import vehicle_service_can.sql
-- atlas:import vs_my_technician_id.sql
-- atlas:import ../tables/vs_job_card_problems.sql
-- atlas:import ../tables/vs_job_card_spares.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create "vs_remove_my_spare" function
CREATE FUNCTION "vs_remove_my_spare" ("p_spare" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  me uuid := vs_my_technician_id();
  spare vs_job_card_spares%ROWTYPE;
  prob vs_job_card_problems%ROWTYPE;
  card_status text;
BEGIN
  IF NOT vehicle_service_can('record_own_work') THEN RAISE EXCEPTION 'You are not allowed to remove spares'; END IF;
  SELECT * INTO spare FROM vs_job_card_spares WHERE id = p_spare;
  IF spare.id IS NULL THEN RAISE EXCEPTION 'Spare not found'; END IF;
  SELECT status INTO card_status FROM vs_job_cards WHERE id = spare.job_card_id FOR UPDATE;
  SELECT * INTO prob FROM vs_job_card_problems WHERE id = spare.problem_id;
  IF spare.price_list_id IS NULL OR spare.entered_by IS DISTINCT FROM auth.uid()
     OR me IS NULL OR prob.technician_id IS DISTINCT FROM me THEN
    RAISE EXCEPTION 'You can remove only spares you fitted on your own problem';
  END IF;
  IF card_status <> 'open' OR prob.status <> 'open' THEN RAISE EXCEPTION 'The problem is finished; ask the service advisor'; END IF;
  DELETE FROM vs_job_card_spares WHERE id = p_spare;
END;
$$;
-- set comment to function: "vs_remove_my_spare"
COMMENT ON FUNCTION "vs_remove_my_spare" IS 'A technician removes a price-list spare they fitted, while their problem is open (KAN-123).';
