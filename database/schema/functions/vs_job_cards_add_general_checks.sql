-- atlas:import ../tables/vs_checklist_items.sql
-- atlas:import ../tables/vs_job_card_checks.sql
-- atlas:import ../tables/vs_units.sql

-- create "vs_job_cards_add_general_checks" function
CREATE FUNCTION "vs_job_cards_add_general_checks" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO vs_job_card_checks (job_card_id, checklist_item_id, label, sort_order, action_label)
  SELECT NEW.id, i.id, i.label, i.sort_order, i.action_label
  FROM vs_checklist_items i
  WHERE i.problem_type_id IS NULL AND i.service_type_id = NEW.service_type_id AND i.active
    AND (i.unit_kind IS NULL OR i.unit_kind = (SELECT u.kind FROM vs_units u WHERE u.id = NEW.unit_id));
  RETURN NEW;
END;
$$;
