-- atlas:import ../tables/vs_job_card_stage_logs.sql
-- atlas:import ../tables/vs_job_cards.sql
-- atlas:import ../tables/vs_technicians.sql

-- create "vs_job_card_stage_logs_wip_limit" function
CREATE FUNCTION "vs_job_card_stage_logs_wip_limit" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  other_card text;
  tech_name text;
BEGIN
  IF NEW.technician_id IS NULL OR NEW.ended_at IS NOT NULL THEN RETURN NEW; END IF;
  SELECT jc.job_card_no INTO other_card
    FROM vs_job_card_stage_logs l JOIN vs_job_cards jc ON jc.id = l.job_card_id
   WHERE l.technician_id = NEW.technician_id AND l.ended_at IS NULL AND l.id <> NEW.id
   LIMIT 1;
  IF other_card IS NOT NULL THEN
    SELECT name INTO tech_name FROM vs_technicians WHERE id = NEW.technician_id;
    RAISE EXCEPTION '% already has a stage running on %; stop it before starting another', COALESCE(tech_name, 'This technician'), other_card;
  END IF;
  RETURN NEW;
END;
$$;
