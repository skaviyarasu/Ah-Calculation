-- atlas:import vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_handovers.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create "vs_record_handover" function
CREATE FUNCTION "vs_record_handover" ("p_job_card" uuid, "p_work_explained" boolean, "p_old_parts_shown" boolean, "p_advice_given" boolean, "p_note" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to record handovers';
  END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF card.status <> 'completed' OR card.delivered_at IS NOT NULL THEN
    RAISE EXCEPTION 'The handover is recorded when a completed job card is delivered';
  END IF;
  IF p_work_explained IS NULL OR p_old_parts_shown IS NULL OR p_advice_given IS NULL THEN
    RAISE EXCEPTION 'Answer every handover question';
  END IF;
  IF NOT (p_work_explained AND p_old_parts_shown AND p_advice_given) AND NULLIF(btrim(p_note), '') IS NULL THEN
    RAISE EXCEPTION 'Note why, for each handover question answered no';
  END IF;
  INSERT INTO vs_job_card_handovers (job_card_id, work_explained, old_parts_shown, advice_given, note)
  VALUES (card.id, p_work_explained, p_old_parts_shown, p_advice_given, NULLIF(btrim(p_note), ''))
  ON CONFLICT (job_card_id) DO UPDATE
    SET work_explained = EXCLUDED.work_explained, old_parts_shown = EXCLUDED.old_parts_shown, advice_given = EXCLUDED.advice_given,
        note = EXCLUDED.note, recorded_at = EXCLUDED.recorded_at, recorded_by = auth.uid();
END;
$$;
