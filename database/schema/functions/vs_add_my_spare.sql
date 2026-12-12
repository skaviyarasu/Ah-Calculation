-- atlas:import vehicle_service_can.sql
-- atlas:import vs_my_technician_id.sql
-- atlas:import ../tables/vs_andon_calls.sql
-- atlas:import ../tables/vs_component_spares.sql
-- atlas:import ../tables/vs_deviation_reasons.sql
-- atlas:import ../tables/vs_job_card_problems.sql
-- atlas:import ../tables/vs_job_card_spares.sql
-- atlas:import ../tables/vs_job_cards.sql
-- atlas:import ../tables/vs_service_types.sql
-- atlas:import ../tables/vs_units.sql

-- create "vs_add_my_spare" function
CREATE FUNCTION "vs_add_my_spare" ("p_problem" uuid, "p_price_item" uuid, "p_quantity" integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  me uuid := vs_my_technician_id();
  card vs_job_cards%ROWTYPE;
  prob vs_job_card_problems%ROWTYPE;
  item vs_component_spares%ROWTYPE;
  card_kind text;
  at_repair boolean;
  cost numeric;
  used numeric;
  reason uuid;
  spare_id uuid;
BEGIN
  IF NOT vehicle_service_can('record_own_work') THEN RAISE EXCEPTION 'You are not allowed to record spares'; END IF;
  IF p_quantity IS NULL OR p_quantity <= 0 THEN RAISE EXCEPTION 'Quantity must be at least 1'; END IF;

  SELECT jc.* INTO card FROM vs_job_cards jc JOIN vs_job_card_problems p ON p.job_card_id = jc.id
   WHERE p.id = p_problem FOR UPDATE OF jc;
  IF card.id IS NULL THEN RAISE EXCEPTION 'Problem not found'; END IF;
  SELECT * INTO prob FROM vs_job_card_problems WHERE id = p_problem;
  IF me IS NULL OR prob.technician_id IS DISTINCT FROM me THEN RAISE EXCEPTION 'This problem is not assigned to you'; END IF;
  IF card.status <> 'open' THEN RAISE EXCEPTION 'The job card is not open'; END IF;
  IF card.phase IN ('inspection', 'quotation') THEN RAISE EXCEPTION 'Spares are fitted once the customer has approved the work'; END IF;
  IF prob.status <> 'open' THEN RAISE EXCEPTION 'This problem is already finished'; END IF;
  IF prob.approval <> 'approved' THEN RAISE EXCEPTION 'The customer has not approved this problem'; END IF;
  SELECT st.spares_at_repair INTO at_repair FROM vs_service_types st WHERE st.id = card.service_type_id;
  IF NOT COALESCE(at_repair, false) THEN RAISE EXCEPTION 'Spares for this service type are added by the service advisor'; END IF;

  SELECT kind INTO card_kind FROM vs_units WHERE id = card.unit_id;
  SELECT * INTO item FROM vs_component_spares WHERE id = p_price_item;
  IF item.id IS NULL OR NOT item.active OR item.service_type_id <> card.service_type_id
     OR (item.unit_kind IS NOT NULL AND item.unit_kind IS DISTINCT FROM card_kind) THEN
    RAISE EXCEPTION 'This spare is not on the price list for this unit';
  END IF;

  cost := round(item.unit_price * p_quantity * (1 + item.gst_pct / 100), 2);
  SELECT COALESCE(sum(round(s.amount * (1 + s.gst_pct / 100), 2)), 0) INTO used FROM vs_job_card_spares s WHERE s.job_card_id = card.id;

  IF card.spares_limit IS NOT NULL AND used + cost > card.spares_limit THEN
    -- Stop and call: the advisor asks the customer before the limit is crossed (one open call per job card).
    SELECT id INTO reason FROM vs_deviation_reasons WHERE lower(name) = 'spares limit reached';
    IF reason IS NOT NULL AND NOT EXISTS (
         SELECT 1 FROM vs_andon_calls a WHERE a.job_card_id = card.id AND a.reason_id = reason AND a.resolved_at IS NULL) THEN
      INSERT INTO vs_andon_calls (job_card_id, problem_id, reason_id, note)
      VALUES (card.id, p_problem, reason,
              format('Needs %s x %s (Rs %s incl. GST). Spares so far Rs %s of the Rs %s limit: ask the customer.',
                     p_quantity, item.description, cost, used, card.spares_limit));
    END IF;
    RETURN jsonb_build_object('added', false, 'limit', card.spares_limit, 'used', used, 'needed', cost, 'andon', reason IS NOT NULL);
  END IF;

  INSERT INTO vs_job_card_spares (job_card_id, problem_id, description, part_no, quantity, unit_price, gst_pct, entered_by, price_list_id)
  VALUES (card.id, p_problem, item.description, item.part_no, p_quantity, item.unit_price, item.gst_pct, auth.uid(), item.id)
  RETURNING id INTO spare_id;
  RETURN jsonb_build_object('added', true, 'id', spare_id, 'limit', card.spares_limit, 'used', used + cost, 'needed', cost, 'andon', false);
END;
$$;
-- set comment to function: "vs_add_my_spare"
COMMENT ON FUNCTION "vs_add_my_spare" IS 'A technician fits a spare from the price list on their own approved open problem; over the job card spares limit it adds nothing and raises an andon call (KAN-123).';
