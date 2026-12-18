-- atlas:import vs_is_service_admin.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create "vs_reopen_job_card" function
CREATE FUNCTION "vs_reopen_job_card" ("p_job_card" uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  current_status TEXT;
  new_status TEXT;
BEGIN
  IF NOT vs_is_service_admin() THEN
    RAISE EXCEPTION 'Only an administrator or a service admin can reopen a job card';
  END IF;
  SELECT status INTO current_status FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF current_status IS NULL THEN RAISE EXCEPTION 'Job card not found'; END IF;
  new_status := CASE current_status WHEN 'closed' THEN 'completed' WHEN 'completed' THEN 'open' END;
  IF new_status IS NULL THEN RAISE EXCEPTION 'The job card is already open'; END IF;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  IF new_status = 'completed' THEN
    UPDATE vs_job_cards SET status = 'completed', closed_at = NULL, closed_by = NULL, closed_without_delivery_reason = NULL WHERE id = p_job_card;
  ELSE
    UPDATE vs_job_cards SET status = 'open', completed_at = NULL, completed_by = NULL WHERE id = p_job_card;
  END IF;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
  RETURN new_status;
END;
$$;
