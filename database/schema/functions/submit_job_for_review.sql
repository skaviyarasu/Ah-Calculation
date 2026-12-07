-- atlas:import is_current_user_admin.sql
-- atlas:import ../tables/battery_optimization_jobs.sql

-- create "submit_job_for_review" function
CREATE FUNCTION "submit_job_for_review" ("job_id" uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  job_user_id UUID;
  current_status TEXT;
BEGIN
  -- Get job details
  SELECT user_id, status INTO job_user_id, current_status
  FROM battery_optimization_jobs
  WHERE id = job_id;
  
  -- Check if job exists
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Job not found';
  END IF;
  
  -- Check if user is the creator or admin
  IF auth.uid() != job_user_id AND NOT is_current_user_admin() THEN
    RAISE EXCEPTION 'Only the job creator can submit for review';
  END IF;
  
  -- Check if job is in valid state
  IF current_status NOT IN ('draft', 'needs_modification') THEN
    RAISE EXCEPTION 'Job must be in draft or needs_modification status';
  END IF;
  
  -- Update status
  UPDATE battery_optimization_jobs
  SET status = 'pending_review',
      updated_at = NOW()
  WHERE id = job_id;
  
  RETURN TRUE;
END;
$$;
