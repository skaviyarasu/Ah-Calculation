-- atlas:import ../tables/vs_job_card_problems.sql

-- create "vs_job_card_quote_lines_analysis_check" function
CREATE FUNCTION "vs_job_card_quote_lines_analysis_check" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM vs_job_card_problems p WHERE p.id = NEW.problem_id AND p.needs_analysis AND p.analysis_done_at IS NULL) THEN
    RAISE EXCEPTION 'Finish the analysis of this problem before quoting it';
  END IF;
  RETURN NEW;
END;
$$;
