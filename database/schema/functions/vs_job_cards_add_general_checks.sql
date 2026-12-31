-- atlas:import ../tables/vs_checklist_items.sql
-- atlas:import ../tables/vs_job_card_problems.sql
-- atlas:import ../tables/vs_problem_types.sql
-- atlas:import ../tables/vs_job_card_checks.sql
-- atlas:import ../tables/vs_units.sql

-- create "vs_job_cards_add_general_checks" function
CREATE FUNCTION "vs_job_cards_add_general_checks" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO vs_job_card_checks (job_card_id, checklist_item_id, label, sort_order, action_label, answer_format, problem_answer, photo_when_not_ok)
  SELECT NEW.id, i.id, i.label, i.sort_order, i.action_label, i.answer_format, i.problem_answer, i.photo_when_not_ok
  FROM vs_checklist_items i
  WHERE i.problem_type_id IS NULL AND i.service_type_id = NEW.service_type_id AND i.active
    AND (i.unit_kind IS NULL OR i.unit_kind = (SELECT u.kind FROM vs_units u WHERE u.id = NEW.unit_id))
    AND (i.visit_kinds IS NULL OR NEW.visit_kind = ANY (i.visit_kinds));
  -- KAN-126: a general service gets its package as its first problem. KAN-127: a field service gets the field visit charge.
  IF NEW.visit_kind IN ('general', 'field') THEN
    INSERT INTO vs_job_card_problems (job_card_id, description, source, problem_type_id, sort_order)
    SELECT NEW.id, t.name, 'customer', t.id, 0
      FROM vs_problem_types t
     WHERE t.service_type_id = NEW.service_type_id AND t.active
       AND ((NEW.visit_kind = 'general' AND t.is_package) OR (NEW.visit_kind = 'field' AND t.is_field_fee));
  END IF;
  RETURN NEW;
END;
$$;
