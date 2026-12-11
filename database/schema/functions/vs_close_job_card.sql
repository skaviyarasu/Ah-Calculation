-- atlas:import is_current_user_admin.sql
-- atlas:import vehicle_service_can.sql
-- atlas:import vs_refresh_job_card_deviations.sql
-- atlas:import ../tables/vs_job_card_deviations.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create "vs_close_job_card" function
CREATE FUNCTION "vs_close_job_card" ("p_job_card" uuid, "p_reason" text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  current_status TEXT;
  delivered TIMESTAMPTZ;
  why TEXT := NULLIF(btrim(p_reason), '');
  unexplained INTEGER;
BEGIN
  IF NOT vehicle_service_can('record_job_charges') THEN
    RAISE EXCEPTION 'You are not allowed to close job cards';
  END IF;
  SELECT status, delivered_at INTO current_status, delivered FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF current_status IS NULL THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF current_status <> 'completed' THEN RAISE EXCEPTION 'Only a completed job card can be closed (it is %)', current_status; END IF;
  -- KAN-113: closed only after delivery; an administrator may close without one, with a reason.
  IF delivered IS NULL THEN
    IF NOT is_current_user_admin() THEN
      RAISE EXCEPTION 'Record the delivery before closing the job card';
    END IF;
    IF why IS NULL THEN
      RAISE EXCEPTION 'Give the reason for closing without a delivery';
    END IF;
  ELSE
    why := NULL;
  END IF;
  PERFORM vs_refresh_job_card_deviations(p_job_card);
  SELECT count(*) INTO unexplained FROM vs_job_card_deviations WHERE job_card_id = p_job_card AND reason_id IS NULL;
  IF unexplained > 0 THEN
    RAISE EXCEPTION 'Give a reason for every deviation before closing (% without a reason)', unexplained;
  END IF;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards SET status = 'closed', closed_at = timezone('utc', now()), closed_by = auth.uid(),
         closed_without_delivery_reason = why
    WHERE id = p_job_card;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;
