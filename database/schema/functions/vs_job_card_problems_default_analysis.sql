-- atlas:import ../tables/vs_job_cards.sql
-- atlas:import ../tables/vs_problem_types.sql
-- atlas:import ../tables/vs_service_types.sql

-- create "vs_job_card_problems_default_analysis" function
CREATE FUNCTION "vs_job_card_problems_default_analysis" () RETURNS trigger LANGUAGE plpgsql SET "search_path" = public AS $$
DECLARE
  none_needed boolean;
BEGIN
  IF NEW.problem_type_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.problem_type_id IS DISTINCT FROM OLD.problem_type_id) THEN
    IF NEW.analysis_started_at IS NULL THEN
      SELECT t.needs_analysis, t.analysis_hours INTO NEW.needs_analysis, NEW.analysis_hours
        FROM vs_problem_types t WHERE t.id = NEW.problem_type_id;
      NEW.needs_analysis := COALESCE(NEW.needs_analysis, false);
    END IF;
    IF NEW.outsource_sent_at IS NULL THEN
      SELECT t.is_outsourced INTO NEW.outsourced FROM vs_problem_types t WHERE t.id = NEW.problem_type_id;
      NEW.outsourced := COALESCE(NEW.outsourced, false);
    END IF;
    IF NEW.spares_state = 'not_checked' THEN
      SELECT t.no_spares_needed INTO none_needed FROM vs_problem_types t WHERE t.id = NEW.problem_type_id;
      IF COALESCE(none_needed, false) THEN
        NEW.spares_state := 'in_hand';
      END IF;
    END IF;
  END IF;
  -- KAN-123: spares are picked during the repair, so there is nothing to check or order first.
  IF TG_OP = 'INSERT' AND NEW.spares_state = 'not_checked'
     AND EXISTS (SELECT 1 FROM vs_job_cards c JOIN vs_service_types st ON st.id = c.service_type_id
                  WHERE c.id = NEW.job_card_id AND st.spares_at_repair) THEN
    NEW.spares_state := 'in_hand';
  END IF;
  RETURN NEW;
END;
$$;
