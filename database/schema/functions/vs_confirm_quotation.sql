-- atlas:import vehicle_service_can.sql
-- atlas:import vs_job_card_not_ready.sql
-- atlas:import ../tables/vs_job_card_problems.sql
-- atlas:import ../tables/vs_job_card_quotations.sql
-- atlas:import ../tables/vs_job_cards.sql
-- atlas:import ../tables/vs_service_types.sql

-- create "vs_confirm_quotation" function
CREATE FUNCTION "vs_confirm_quotation" ("p_job_card" uuid, "p_firm_delivery_at" timestamptz) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  quote vs_job_card_quotations%ROWTYPE;
  phases TEXT[];
  nxt TEXT;
  n INTEGER;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to confirm quotations';
  END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF card.status <> 'open' OR card.phase <> 'quotation' THEN
    RAISE EXCEPTION 'The job card must be open and in the quotation phase';
  END IF;
  IF p_firm_delivery_at IS NULL THEN RAISE EXCEPTION 'Enter the firm delivery date and time agreed with the customer'; END IF;
  SELECT * INTO quote FROM vs_job_card_quotations WHERE job_card_id = card.id ORDER BY version DESC LIMIT 1;
  IF quote.id IS NULL THEN RAISE EXCEPTION 'Issue a quotation first'; END IF;
  SELECT count(*) INTO n FROM vs_job_card_problems p
   WHERE p.job_card_id = card.id AND NOT quote.problems @> jsonb_build_array(jsonb_build_object('id', p.id));
  IF n > 0 THEN RAISE EXCEPTION 'Some problems are not on the latest quotation; issue a new version first'; END IF;
  -- KAN-113: every problem has a type.
  SELECT count(*) INTO n FROM vs_job_card_problems WHERE job_card_id = card.id AND problem_type_id IS NULL;
  IF n > 0 THEN RAISE EXCEPTION 'Give every problem a problem type first (% without a type)', n; END IF;
  SELECT count(*) INTO n FROM vs_job_card_problems WHERE job_card_id = card.id AND approval = 'pending';
  IF n > 0 THEN RAISE EXCEPTION 'Record the customer''s decision on every problem first (% pending)', n; END IF;
  IF NOT EXISTS (SELECT 1 FROM vs_job_card_problems WHERE job_card_id = card.id AND approval = 'approved') THEN
    RAISE EXCEPTION 'The customer approved no problem; nothing to plan';
  END IF;

  SELECT t.phases INTO phases FROM vs_service_types t WHERE t.id = card.service_type_id;
  nxt := phases[array_position(phases, 'quotation') + 1];
  IF nxt = 'in_service' THEN
    n := vs_job_card_not_ready(card.id);
    IF n > 0 THEN
      RAISE EXCEPTION 'Not ready to start: % problem(s) still wait for spares or outsourced work; mark them ready first', n;
    END IF;
  END IF;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards
     SET firm_delivery_at = p_firm_delivery_at, firm_set_at = timezone('utc', now()), firm_set_by = auth.uid(),
         revised_delivery_at = NULL, phase = COALESCE(nxt, phase)
   WHERE id = card.id;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;
