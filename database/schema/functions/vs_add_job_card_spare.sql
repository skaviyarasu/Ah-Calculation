-- atlas:import vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_problems.sql
-- atlas:import ../tables/vs_job_card_spares.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create "vs_add_job_card_spare" function
CREATE FUNCTION "vs_add_job_card_spare" ("p_problem" uuid, "p_description" text, "p_part_no" text, "p_quantity" integer, "p_unit_price" numeric, "p_gst_pct" numeric DEFAULT 18) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  spare_id UUID;
BEGIN
  IF p_description IS NULL OR btrim(p_description) = '' THEN
    RAISE EXCEPTION 'Describe the spare';
  END IF;
  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'Quantity must be at least 1';
  END IF;
  IF p_unit_price IS NULL OR p_unit_price < 0 THEN
    RAISE EXCEPTION 'Enter a unit price of 0 or more';
  END IF;
  IF p_gst_pct IS NULL OR p_gst_pct < 0 OR p_gst_pct > 100 THEN
    RAISE EXCEPTION 'GST must be between 0 and 100 %%';
  END IF;

  SELECT jc.* INTO card FROM vs_job_cards jc
    JOIN vs_job_card_problems p ON p.job_card_id = jc.id
    WHERE p.id = p_problem
    FOR UPDATE OF jc;
  IF card.id IS NULL THEN RAISE EXCEPTION 'Problem not found'; END IF;
  IF card.status = 'completed' THEN
    IF NOT vehicle_service_can('record_job_charges') THEN RAISE EXCEPTION 'You are not allowed to record spares'; END IF;
  ELSIF card.status = 'open' AND card.phase NOT IN ('inspection', 'quotation') THEN
    IF NOT (vehicle_service_can('manage_job_cards') OR vehicle_service_can('record_job_charges')) THEN
      RAISE EXCEPTION 'You are not allowed to record spares';
    END IF;
  ELSE
    RAISE EXCEPTION 'Spares can be recorded once the work is approved and planned, or after the job card is completed';
  END IF;

  INSERT INTO vs_job_card_spares (job_card_id, problem_id, description, part_no, quantity, unit_price, gst_pct, entered_by)
  VALUES (card.id, p_problem, btrim(p_description), NULLIF(btrim(p_part_no), ''), p_quantity, p_unit_price, p_gst_pct, auth.uid())
  RETURNING id INTO spare_id;

  RETURN spare_id;
END;
$$;
