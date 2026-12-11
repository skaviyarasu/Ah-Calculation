-- atlas:import ../tables/vs_problem_types.sql

-- create "vs_job_card_problems_default_analysis" function
CREATE FUNCTION "vs_job_card_problems_default_analysis" () RETURNS trigger LANGUAGE plpgsql SET "search_path" = public AS $$
BEGIN
  IF NEW.problem_type_id IS NOT NULL AND NEW.analysis_started_at IS NULL
     AND (TG_OP = 'INSERT' OR NEW.problem_type_id IS DISTINCT FROM OLD.problem_type_id) THEN
    SELECT t.needs_analysis, t.analysis_hours INTO NEW.needs_analysis, NEW.analysis_hours
      FROM vs_problem_types t WHERE t.id = NEW.problem_type_id;
    NEW.needs_analysis := COALESCE(NEW.needs_analysis, false);
  END IF;
  RETURN NEW;
END;
$$;
