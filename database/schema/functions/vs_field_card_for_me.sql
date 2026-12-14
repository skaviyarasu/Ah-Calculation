-- atlas:import vehicle_service_can.sql
-- atlas:import vs_job_card_is_mine.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create "vs_field_card_for_me" function
CREATE FUNCTION "vs_field_card_for_me" ("p_job_card" uuid) RETURNS "vs_job_cards" LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
BEGIN
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF NOT (vehicle_service_can('manage_job_cards') OR (vehicle_service_can('record_own_work') AND vs_job_card_is_mine(card.id))) THEN
    RAISE EXCEPTION 'This field visit is not assigned to you';
  END IF;
  IF card.visit_kind IS DISTINCT FROM 'field' THEN RAISE EXCEPTION 'This job card is not a field service'; END IF;
  IF card.status <> 'open' THEN RAISE EXCEPTION 'The job card is not open'; END IF;
  RETURN card;
END;
$$;
-- set comment to function: "vs_field_card_for_me"
COMMENT ON FUNCTION "vs_field_card_for_me" IS 'Locks and returns an open field service job card the signed-in advisor or field technician may work on; raises otherwise (KAN-127).';
