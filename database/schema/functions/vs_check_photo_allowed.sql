-- atlas:import vehicle_service_can.sql
-- atlas:import vs_my_technician_id.sql
-- atlas:import vs_job_card_is_mine.sql
-- atlas:import ../tables/vs_job_card_checks.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create "vs_check_photo_allowed" function
CREATE FUNCTION "vs_check_photo_allowed" ("p_name" text, "p_write" boolean) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
BEGIN
  IF p_name IS NULL OR p_name !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$' THEN RETURN false; END IF;
  SELECT j.* INTO card FROM vs_job_cards j JOIN vs_job_card_checks c ON c.job_card_id = j.id
   WHERE j.id = split_part(p_name, '/', 1)::uuid AND c.id = split_part(p_name, '/', 2)::uuid;
  IF NOT FOUND THEN RETURN false; END IF;
  IF p_write THEN
    RETURN card.status = 'open' AND (vehicle_service_can('manage_job_cards')
      OR (vehicle_service_can('record_own_work') AND card.inspection_done_at IS NULL AND COALESCE(card.inspection_technician_id = vs_my_technician_id(), false)));
  END IF;
  RETURN vehicle_service_can('view_job_cards') OR (vehicle_service_can('record_own_work') AND vs_job_card_is_mine(card.id));
EXCEPTION WHEN invalid_text_representation THEN
  RETURN false;
END;
$$;
-- set comment to function: "vs_check_photo_allowed"
COMMENT ON FUNCTION "vs_check_photo_allowed" IS 'May the signed-in user add (p_write) or see the check photo with this file name (job card id / check id / file)? Used by the storage policies of service-check-photos.';
