-- atlas:import ../tables/vs_checklist_items.sql
-- atlas:import ../tables/vs_job_card_checks.sql

-- create "vs_job_card_problems_type_checks" function
CREATE FUNCTION "vs_job_card_problems_type_checks" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.problem_type_id IS NOT DISTINCT FROM OLD.problem_type_id THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    DELETE FROM vs_job_card_checks c
    WHERE c.problem_id = NEW.id AND c.result IS NULL AND c.checklist_item_id IS NOT NULL;
  END IF;
  IF NEW.problem_type_id IS NOT NULL THEN
    INSERT INTO vs_job_card_checks (job_card_id, problem_id, checklist_item_id, label, sort_order, answer_format, problem_answer, photo_when_not_ok)
    SELECT NEW.job_card_id, NEW.id, i.id, i.label, i.sort_order, i.answer_format, i.problem_answer, i.photo_when_not_ok
    FROM vs_checklist_items i
    WHERE i.problem_type_id = NEW.problem_type_id AND i.active
      AND NOT EXISTS (SELECT 1 FROM vs_job_card_checks c WHERE c.problem_id = NEW.id AND c.checklist_item_id = i.id);
  END IF;
  RETURN NEW;
END;
$$;
