-- KAN-110: the inspection is assigned to a technician, planned, and done from My work.

-- One stage per service type times the inspection.
ALTER TABLE "vs_stages" ADD COLUMN "inspection_stage" boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "vs_stages_inspection_idx" ON "vs_stages" ("service_type_id") WHERE inspection_stage;
COMMENT ON COLUMN "vs_stages"."inspection_stage" IS 'The stage that times the job card''s inspection (one per service type, KAN-110).';
-- Seed: the first active stage named like "inspection" of each service type (others are set in Service set-up).
UPDATE vs_stages SET inspection_stage = true
 WHERE id IN (SELECT DISTINCT ON (service_type_id) id FROM vs_stages WHERE active AND name ILIKE '%inspection%' ORDER BY service_type_id, sort_order, name);

ALTER TABLE "vs_job_cards"
  ADD COLUMN "inspection_technician_id" uuid NULL,
  ADD COLUMN "inspection_planned_start_at" timestamptz NULL,
  ADD COLUMN "inspection_planned_end_at" timestamptz NULL,
  ADD COLUMN "inspection_done_at" timestamptz NULL,
  ADD CONSTRAINT "vs_job_cards_inspection_plan_check" CHECK (((inspection_planned_start_at IS NULL) = (inspection_planned_end_at IS NULL)) AND ((inspection_planned_end_at IS NULL) OR (inspection_planned_end_at >= inspection_planned_start_at))),
  ADD CONSTRAINT "vs_job_cards_inspection_technician_id_fkey" FOREIGN KEY ("inspection_technician_id") REFERENCES "vs_technicians" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT;
COMMENT ON COLUMN "vs_job_cards"."inspection_technician_id" IS 'Technician who does the inspection, on My work (KAN-110).';
COMMENT ON COLUMN "vs_job_cards"."inspection_done_at" IS 'When the inspection technician finished the inspection (vs_finish_my_inspection, KAN-110).';

ALTER TABLE "vs_job_card_checks"
  ADD COLUMN "technician_id" uuid NULL,
  ADD CONSTRAINT "vs_job_card_checks_technician_id_fkey" FOREIGN KEY ("technician_id") REFERENCES "vs_technicians" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT;

-- Checks record the answering technician; inspection_done_at only through vs_finish_my_inspection.
CREATE OR REPLACE FUNCTION "vs_job_card_checks_before_write" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.result IS DISTINCT FROM OLD.result THEN
    IF NEW.result IS NULL THEN
      NEW.checked_by := NULL;
      NEW.checked_at := NULL;
      NEW.technician_id := NULL;
    ELSE
      NEW.checked_by := auth.uid();
      NEW.checked_at := timezone('utc', now());
      -- KAN-110: the technician linked to the login, when a technician answers.
      NEW.technician_id := vs_my_technician_id();
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE FUNCTION "vs_job_cards_before_update" () RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  st vs_service_types%ROWTYPE;
BEGIN
  IF NEW.service_type_id IS DISTINCT FROM OLD.service_type_id THEN
    RAISE EXCEPTION 'The service type of a job card cannot be changed';
  END IF;
  IF current_setting('vehicle_service.status_change', TRUE) IS DISTINCT FROM 'on' THEN
    IF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.completed_at IS DISTINCT FROM OLD.completed_at OR NEW.completed_by IS DISTINCT FROM OLD.completed_by
       OR NEW.closed_at IS DISTINCT FROM OLD.closed_at OR NEW.closed_by IS DISTINCT FROM OLD.closed_by
       OR NEW.job_card_no IS DISTINCT FROM OLD.job_card_no OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
      RAISE EXCEPTION 'Use complete / close / reopen to change the status of a job card';
    END IF;
    IF NEW.inspection_done_at IS DISTINCT FROM OLD.inspection_done_at THEN
      RAISE EXCEPTION 'The inspection is finished by its technician on My work';
    END IF;
    IF NEW.phase IS DISTINCT FROM OLD.phase THEN
      RAISE EXCEPTION 'Use the phase buttons to move a job card to another phase';
    END IF;
    IF NEW.revised_delivery_at IS DISTINCT FROM OLD.revised_delivery_at THEN
      RAISE EXCEPTION 'Use "Revise delivery date" to change the revised delivery date';
    END IF;
    IF NEW.firm_delivery_at IS DISTINCT FROM OLD.firm_delivery_at OR NEW.firm_set_at IS DISTINCT FROM OLD.firm_set_at
       OR NEW.firm_set_by IS DISTINCT FROM OLD.firm_set_by THEN
      RAISE EXCEPTION 'The firm promise is set by confirming the quotation; use "Revise delivery date" to change it';
    END IF;
    IF NEW.delivered_at IS DISTINCT FROM OLD.delivered_at OR NEW.delivered_by IS DISTINCT FROM OLD.delivered_by THEN
      RAISE EXCEPTION 'Use "Record delivery" to set when the vehicle was delivered';
    END IF;
    IF NEW.expected_delivery_at IS DISTINCT FROM OLD.expected_delivery_at
       AND (EXISTS (SELECT 1 FROM vs_job_card_delivery_revisions r WHERE r.job_card_id = OLD.id) OR OLD.firm_delivery_at IS NOT NULL) THEN
      RAISE EXCEPTION 'The delivery promise has been revised or made firm; use "Revise delivery date" instead';
    END IF;
  END IF;
  SELECT * INTO st FROM vs_service_types WHERE id = NEW.service_type_id;
  IF st.needs_vehicle AND NEW.vehicle_id IS NULL AND OLD.vehicle_id IS NOT NULL THEN
    RAISE EXCEPTION 'This service type needs a vehicle on the job card';
  END IF;
  IF st.needs_serial AND NEW.unit_id IS NULL AND OLD.unit_id IS NOT NULL THEN
    RAISE EXCEPTION 'This service type needs a unit on the job card';
  END IF;
  -- Reopened: back to a phase the service type still uses.
  IF NEW.status = 'open' AND OLD.status <> 'open' THEN
    NEW.phase := vs_fit_phase(st.phases, NEW.phase);
  END IF;
  NEW.updated_at := timezone('utc', now());
  RETURN NEW;
END;
$$;

CREATE FUNCTION "vs_inspection_stage_of" ("p_job_card" uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT s.id FROM vs_job_cards jc JOIN vs_stages s ON s.service_type_id = jc.service_type_id AND s.inspection_stage AND s.active WHERE jc.id = p_job_card LIMIT 1 $$;
COMMENT ON FUNCTION "vs_inspection_stage_of" IS 'The inspection stage of the job card''s service type, or null (KAN-110).';
CREATE FUNCTION "vs_assign_inspection" ("p_job_card" uuid, "p_technician" uuid, "p_start" timestamptz, "p_end" timestamptz) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  running_tech uuid;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to assign the inspection';
  END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF card.status <> 'open' OR card.phase <> 'inspection' THEN
    RAISE EXCEPTION 'The inspection is assigned while the job card is in Inspection';
  END IF;
  IF card.inspection_done_at IS NOT NULL THEN RAISE EXCEPTION 'The inspection is already finished'; END IF;
  SELECT l.technician_id INTO running_tech FROM vs_job_card_stage_logs l
   WHERE l.job_card_id = p_job_card AND l.problem_id IS NULL AND l.ended_at IS NULL AND l.stage_id = vs_inspection_stage_of(p_job_card)
   LIMIT 1;
  IF FOUND AND running_tech IS DISTINCT FROM p_technician THEN
    RAISE EXCEPTION 'The inspection is running; stop it before changing the technician';
  END IF;
  IF p_technician IS NULL THEN
    IF p_start IS NOT NULL OR p_end IS NOT NULL THEN RAISE EXCEPTION 'Pick the technician for the planned time'; END IF;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM vs_technicians WHERE id = p_technician AND active) THEN RAISE EXCEPTION 'Pick an active technician'; END IF;
    IF (p_start IS NULL) <> (p_end IS NULL) OR p_end < p_start THEN RAISE EXCEPTION 'Enter the planned start (the end follows from the standard time)'; END IF;
  END IF;
  UPDATE vs_job_cards SET inspection_technician_id = p_technician, inspection_planned_start_at = p_start, inspection_planned_end_at = p_end WHERE id = p_job_card;
END;
$$;
COMMENT ON FUNCTION "vs_assign_inspection" IS 'An advisor assigns (or clears) the inspection technician and planned time of a job card in Inspection (KAN-110).';
CREATE FUNCTION "vs_start_my_inspection" ("p_job_card" uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  me uuid := vs_my_technician_id();
  card vs_job_cards%ROWTYPE;
  stage uuid;
  log_id uuid;
BEGIN
  IF NOT (vehicle_service_can('record_own_work') OR vehicle_service_can('manage_job_cards')) THEN
    RAISE EXCEPTION 'You are not allowed to record work';
  END IF;
  IF me IS NULL THEN RAISE EXCEPTION 'Your login is not linked to a technician yet; ask the admin to link it in Service set-up'; END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card;
  IF NOT FOUND THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF card.inspection_technician_id IS DISTINCT FROM me THEN RAISE EXCEPTION 'This inspection is not assigned to you'; END IF;
  IF card.status <> 'open' OR card.phase <> 'inspection' THEN RAISE EXCEPTION 'The job card is no longer in Inspection'; END IF;
  IF card.inspection_done_at IS NOT NULL THEN RAISE EXCEPTION 'The inspection is already finished'; END IF;
  stage := vs_inspection_stage_of(p_job_card);
  IF stage IS NULL THEN RAISE EXCEPTION 'No inspection stage is set for this service type; ask the admin to mark one in Service set-up'; END IF;
  -- The stage-log triggers still allow one running stage per technician.
  INSERT INTO vs_job_card_stage_logs (job_card_id, stage_id, problem_id, technician_id)
  VALUES (p_job_card, stage, NULL, me)
  RETURNING id INTO log_id;
  RETURN log_id;
END;
$$;
COMMENT ON FUNCTION "vs_start_my_inspection" IS 'A technician starts the inspection assigned to them; time is logged on the inspection stage (KAN-110).';
CREATE FUNCTION "vs_answer_my_check" ("p_check" uuid, "p_result" text, "p_notes" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  me uuid := vs_my_technician_id();
  card vs_job_cards%ROWTYPE;
  chk vs_job_card_checks%ROWTYPE;
BEGIN
  IF NOT (vehicle_service_can('record_own_work') OR vehicle_service_can('manage_job_cards')) THEN
    RAISE EXCEPTION 'You are not allowed to record work';
  END IF;
  SELECT * INTO chk FROM vs_job_card_checks WHERE id = p_check FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Check not found'; END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = chk.job_card_id;
  IF me IS NULL OR card.inspection_technician_id IS DISTINCT FROM me THEN RAISE EXCEPTION 'This inspection is not assigned to you'; END IF;
  IF card.status <> 'open' OR card.phase <> 'inspection' THEN RAISE EXCEPTION 'The job card is no longer in Inspection'; END IF;
  IF card.inspection_done_at IS NOT NULL THEN RAISE EXCEPTION 'The inspection is already finished'; END IF;
  IF NOT EXISTS (SELECT 1 FROM vs_job_card_stage_logs l WHERE l.job_card_id = card.id AND l.problem_id IS NULL AND l.technician_id = me
                  AND l.ended_at IS NULL AND l.stage_id = vs_inspection_stage_of(card.id)) THEN
    RAISE EXCEPTION 'Start the inspection first';
  END IF;
  IF p_result IS NOT NULL AND p_result NOT IN ('ok', 'not_ok', 'na') THEN RAISE EXCEPTION 'Choose OK, Not OK or Not applicable'; END IF;
  IF p_result = 'not_ok' AND NULLIF(btrim(p_notes), '') IS NULL THEN RAISE EXCEPTION 'Type what is wrong'; END IF;
  UPDATE vs_job_card_checks SET result = p_result, notes = NULLIF(btrim(p_notes), '') WHERE id = p_check;
END;
$$;
COMMENT ON FUNCTION "vs_answer_my_check" IS 'A technician records a check of the inspection assigned to them, while it runs (KAN-110).';
CREATE FUNCTION "vs_finish_my_inspection" ("p_job_card" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  me uuid := vs_my_technician_id();
  card vs_job_cards%ROWTYPE;
  log_id uuid;
  left_count integer;
BEGIN
  IF NOT (vehicle_service_can('record_own_work') OR vehicle_service_can('manage_job_cards')) THEN
    RAISE EXCEPTION 'You are not allowed to record work';
  END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF me IS NULL OR card.inspection_technician_id IS DISTINCT FROM me THEN RAISE EXCEPTION 'This inspection is not assigned to you'; END IF;
  IF card.status <> 'open' OR card.phase <> 'inspection' THEN RAISE EXCEPTION 'The job card is no longer in Inspection'; END IF;
  IF card.inspection_done_at IS NOT NULL THEN RAISE EXCEPTION 'The inspection is already finished'; END IF;
  SELECT l.id INTO log_id FROM vs_job_card_stage_logs l
   WHERE l.job_card_id = p_job_card AND l.problem_id IS NULL AND l.technician_id = me AND l.ended_at IS NULL AND l.stage_id = vs_inspection_stage_of(p_job_card)
   LIMIT 1;
  IF log_id IS NULL THEN RAISE EXCEPTION 'Start the inspection first'; END IF;
  SELECT count(*) INTO left_count FROM vs_job_card_checks WHERE job_card_id = p_job_card AND result IS NULL;
  IF left_count > 0 THEN RAISE EXCEPTION 'Answer every check first: % left', left_count; END IF;
  UPDATE vs_job_card_stage_logs SET ended_at = GREATEST(now(), started_at) WHERE id = log_id;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards SET inspection_done_at = now() WHERE id = p_job_card;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;
COMMENT ON FUNCTION "vs_finish_my_inspection" IS 'A technician finishes the inspection assigned to them once every check is answered (KAN-110).';

-- Signed-in users only (Atlas does not track GRANT / REVOKE here).
REVOKE ALL ON FUNCTION vs_inspection_stage_of(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_inspection_stage_of(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION vs_assign_inspection(uuid, uuid, timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_assign_inspection(uuid, uuid, timestamptz, timestamptz) TO authenticated, service_role;
REVOKE ALL ON FUNCTION vs_start_my_inspection(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_start_my_inspection(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION vs_answer_my_check(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_answer_my_check(uuid, text, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION vs_finish_my_inspection(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_finish_my_inspection(uuid) TO authenticated, service_role;
