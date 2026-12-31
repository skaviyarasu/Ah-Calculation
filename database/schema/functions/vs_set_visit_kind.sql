-- atlas:import vehicle_service_can.sql
-- atlas:import ../tables/vs_checklist_items.sql
-- atlas:import ../tables/vs_job_card_checks.sql
-- atlas:import ../tables/vs_job_card_labour.sql
-- atlas:import ../tables/vs_job_card_problems.sql
-- atlas:import ../tables/vs_job_card_spares.sql
-- atlas:import ../tables/vs_job_card_stage_logs.sql
-- atlas:import ../tables/vs_job_cards.sql
-- atlas:import ../tables/vs_problem_types.sql
-- atlas:import ../tables/vs_service_types.sql
-- atlas:import ../tables/vs_units.sql

-- create "vs_set_visit_kind" function
CREATE FUNCTION "vs_set_visit_kind" ("p_job_card" uuid, "p_kind" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  st vs_service_types%ROWTYPE;
  v_unit_kind text;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to change job cards';
  END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Job card not found'; END IF;
  SELECT * INTO st FROM vs_service_types WHERE id = card.service_type_id;
  IF NOT st.uses_visit_kinds THEN RAISE EXCEPTION '% job cards have no visit kind', st.name; END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('general', 'problem', 'field') THEN
    RAISE EXCEPTION 'Choose General service, Problem attending only or Field service';
  END IF;
  IF card.status <> 'open' OR card.phase <> 'inspection' THEN
    RAISE EXCEPTION 'The visit kind can only change while the job card is in Inspection';
  END IF;
  IF card.visit_kind IS NOT DISTINCT FROM p_kind THEN RETURN; END IF;
  IF card.picked_up_at IS NOT NULL THEN
    RAISE EXCEPTION 'The vehicle was picked up from a field visit; the visit kind stays Field service';
  END IF;
  IF p_kind = 'field' AND card.site_address IS NULL THEN
    RAISE EXCEPTION 'Enter the site address first, then change to Field service';
  END IF;

  -- Leaving a general service or a field service: its package or travel fee goes, unless work or charges are recorded on it.
  IF card.visit_kind IN ('general', 'field') THEN
    IF EXISTS (SELECT 1 FROM vs_job_card_problems p JOIN vs_problem_types t ON t.id = p.problem_type_id
                WHERE p.job_card_id = card.id AND (t.is_package OR t.is_field_fee)
                  AND (EXISTS (SELECT 1 FROM vs_job_card_stage_logs l WHERE l.problem_id = p.id)
                       OR EXISTS (SELECT 1 FROM vs_job_card_labour b WHERE b.problem_id = p.id)
                       OR EXISTS (SELECT 1 FROM vs_job_card_spares s WHERE s.problem_id = p.id))) THEN
      RAISE EXCEPTION 'Work or charges are recorded on the %; remove them first',
        CASE WHEN card.visit_kind = 'general' THEN 'general service package' ELSE 'field visit charge' END;
    END IF;
    DELETE FROM vs_job_card_problems p USING vs_problem_types t
     WHERE p.job_card_id = card.id AND t.id = p.problem_type_id AND (t.is_package OR t.is_field_fee);
  END IF;

  -- The general checklist follows the visit kind; answered checks stay.
  DELETE FROM vs_job_card_checks c USING vs_checklist_items i
   WHERE c.job_card_id = card.id AND c.problem_id IS NULL AND c.result IS NULL AND c.raised_problem_id IS NULL
     AND i.id = c.checklist_item_id AND i.visit_kinds IS NOT NULL AND NOT (p_kind = ANY (i.visit_kinds));
  SELECT u.kind INTO v_unit_kind FROM vs_units u WHERE u.id = card.unit_id;
  INSERT INTO vs_job_card_checks (job_card_id, checklist_item_id, label, sort_order, action_label, answer_format, problem_answer, photo_when_not_ok)
  SELECT card.id, i.id, i.label, i.sort_order, i.action_label, i.answer_format, i.problem_answer, i.photo_when_not_ok
    FROM vs_checklist_items i
   WHERE i.problem_type_id IS NULL AND i.service_type_id = card.service_type_id AND i.active
     AND (i.unit_kind IS NULL OR i.unit_kind = v_unit_kind)
     AND (i.visit_kinds IS NULL OR p_kind = ANY (i.visit_kinds))
     AND NOT EXISTS (SELECT 1 FROM vs_job_card_checks c WHERE c.job_card_id = card.id AND c.problem_id IS NULL AND c.checklist_item_id = i.id);

  IF p_kind IN ('general', 'field') THEN
    INSERT INTO vs_job_card_problems (job_card_id, description, source, problem_type_id, sort_order)
    SELECT card.id, t.name, 'customer', t.id, 0
      FROM vs_problem_types t
     WHERE t.service_type_id = card.service_type_id AND t.active
       AND ((p_kind = 'general' AND t.is_package) OR (p_kind = 'field' AND t.is_field_fee))
       AND NOT EXISTS (SELECT 1 FROM vs_job_card_problems p WHERE p.job_card_id = card.id AND p.problem_type_id = t.id);
  END IF;

  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards SET visit_kind = p_kind WHERE id = card.id;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;
-- set comment to function: "vs_set_visit_kind"
COMMENT ON FUNCTION "vs_set_visit_kind" IS 'The service advisor changes the visit kind during inspection: unanswered general checks follow it, answered ones stay; the general service package or the field visit charge is added or removed (KAN-126, KAN-127).';
