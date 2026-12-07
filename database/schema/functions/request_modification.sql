-- atlas:import current_user_has_role.sql
-- atlas:import is_current_user_admin.sql
-- atlas:import ../tables/battery_optimization_jobs.sql

-- create "request_modification" function
CREATE FUNCTION "request_modification" ("job_id" uuid, "notes" text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  current_status TEXT;
BEGIN
  -- Get job status
  SELECT status INTO current_status
  FROM battery_optimization_jobs
  WHERE id = job_id;
  
  -- Check if job exists
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Job not found';
  END IF;
  
  -- Check if user is verifier or admin
  IF NOT current_user_has_role('verifier') AND NOT is_current_user_admin() THEN
    RAISE EXCEPTION 'Only verifiers can request modifications';
  END IF;
  
  -- Check if job is pending review
  IF current_status != 'pending_review' THEN
    RAISE EXCEPTION 'Job must be in pending_review status';
  END IF;
  
  -- Update job to needs_modification
  UPDATE battery_optimization_jobs
  SET status = 'needs_modification',
      verified_by = auth.uid(),
      verification_notes = notes,
      verified_at = NOW(),
      updated_at = NOW()
  WHERE id = job_id;
  
  RETURN TRUE;
END;
$$;
