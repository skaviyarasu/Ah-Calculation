-- atlas:import vehicle_service_can.sql
-- atlas:import vs_my_technician_id.sql
-- atlas:import ../tables/vs_non_productive_reasons.sql
-- atlas:import ../tables/vs_technician_activities.sql
-- atlas:import ../tables/vs_job_card_stage_logs.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create "vs_start_my_activity" function
CREATE FUNCTION "vs_start_my_activity" ("p_reason" uuid, "p_note" text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  me uuid := vs_my_technician_id();
  running_card text;
  new_id uuid;
BEGIN
  IF NOT (vehicle_service_can('record_own_work') OR vehicle_service_can('manage_job_cards')) THEN
    RAISE EXCEPTION 'You are not allowed to record work';
  END IF;
  IF me IS NULL THEN
    RAISE EXCEPTION 'Your login is not linked to a technician yet; ask the admin to link it in Service set-up';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM vs_non_productive_reasons WHERE id = p_reason AND active) THEN
    RAISE EXCEPTION 'Choose a reason';
  END IF;
  SELECT jc.job_card_no INTO running_card
    FROM vs_job_card_stage_logs l JOIN vs_job_cards jc ON jc.id = l.job_card_id
   WHERE l.technician_id = me AND l.ended_at IS NULL LIMIT 1;
  IF running_card IS NOT NULL THEN
    RAISE EXCEPTION 'Finish your running job on % first: one thing at a time', running_card;
  END IF;
  UPDATE vs_technician_activities SET ended_at = timezone('utc', now()) WHERE technician_id = me AND ended_at IS NULL;
  INSERT INTO vs_technician_activities (technician_id, reason_id, note)
  VALUES (me, p_reason, NULLIF(btrim(COALESCE(p_note, '')), ''))
  RETURNING id INTO new_id;
  RETURN new_id;
END;
$$;
-- set comment to function: "vs_start_my_activity"
COMMENT ON FUNCTION "vs_start_my_activity" IS 'A technician starts non-productive time with a reason on My work (KAN-111).';
