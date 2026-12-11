-- KAN-93 (TPS: level the work, finish before starting): schedule problems to technicians.
--
-- 1. A problem is scheduled with a technician, a planned start and a planned end (the end is
--    worked out in the app from the remaining estimate on the shop calendar). Only approved, open
--    problems whose spares are in hand or ordered with an ETA, and whose outsourced work is back or
--    sent with a due date; never before the spares ETA or the vendor due date.
-- 2. Phase follows the schedule: Planning -> Scheduled when every approved, open problem is
--    scheduled; back to Planning when one is unscheduled; Scheduled -> In service when the first
--    stage starts (the KAN-92 ready gate still applies).
-- 3. WIP limit: a technician can have only one stage running at a time.

ALTER TABLE "vs_job_card_problems"
  ADD COLUMN "planned_start_at" timestamptz NULL,
  ADD COLUMN "planned_end_at" timestamptz NULL,
  ADD CONSTRAINT "vs_job_card_problems_planned_check" CHECK (((planned_start_at IS NULL) = (planned_end_at IS NULL)) AND ((planned_end_at IS NULL) OR (planned_end_at >= planned_start_at)));
CREATE INDEX "vs_job_card_problems_schedule_idx" ON "vs_job_card_problems" ("technician_id", "planned_start_at") WHERE (planned_start_at IS NOT NULL);
COMMENT ON COLUMN "vs_job_card_problems"."planned_start_at" IS 'KAN-93: scheduled start for technician_id; set only through vs_schedule_problem.';

-- Planned times change only through the scheduling functions.
CREATE FUNCTION "vs_job_card_problems_schedule_guard" () RETURNS trigger LANGUAGE plpgsql SET "search_path" = public AS $$
BEGIN
  IF current_setting('vehicle_service.schedule', true) = 'on' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.planned_start_at := NULL;
    NEW.planned_end_at := NULL;
  ELSIF NEW.planned_start_at IS DISTINCT FROM OLD.planned_start_at OR NEW.planned_end_at IS DISTINCT FROM OLD.planned_end_at THEN
    RAISE EXCEPTION 'Schedule a problem with vs_schedule_problem';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "vs_job_card_problems_schedule_guard" BEFORE INSERT OR UPDATE ON "vs_job_card_problems"
  FOR EACH ROW EXECUTE FUNCTION "vs_job_card_problems_schedule_guard"();

-- Planning <-> Scheduled, following the schedule (only when the service type has both phases in a row).
CREATE FUNCTION "vs_job_card_follow_schedule" ("p_job_card" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  phases text[];
  pos integer;
  unscheduled integer;
BEGIN
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF card.status <> 'open' THEN RETURN; END IF;
  SELECT t.phases INTO phases FROM vs_service_types t WHERE t.id = card.service_type_id;
  SELECT count(*) INTO unscheduled FROM vs_job_card_problems
   WHERE job_card_id = card.id AND approval = 'approved' AND status = 'open' AND planned_start_at IS NULL;
  pos := array_position(phases, card.phase);
  IF pos IS NULL THEN RETURN; END IF;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  IF card.phase = 'planning' AND phases[pos + 1] = 'scheduled' AND unscheduled = 0
     AND EXISTS (SELECT 1 FROM vs_job_card_problems WHERE job_card_id = card.id AND approval = 'approved' AND planned_start_at IS NOT NULL) THEN
    UPDATE vs_job_cards SET phase = 'scheduled' WHERE id = card.id;
  ELSIF card.phase = 'scheduled' AND pos > 1 AND phases[pos - 1] = 'planning' AND unscheduled > 0 THEN
    UPDATE vs_job_cards SET phase = 'planning' WHERE id = card.id;
  END IF;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;

CREATE FUNCTION "vs_schedule_problem" ("p_problem" uuid, "p_technician" uuid, "p_start" timestamptz, "p_end" timestamptz) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  prob vs_job_card_problems%ROWTYPE;
  card vs_job_cards%ROWTYPE;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to schedule work';
  END IF;
  SELECT * INTO prob FROM vs_job_card_problems WHERE id = p_problem FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Problem not found'; END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = prob.job_card_id;
  IF card.status <> 'open' OR card.phase NOT IN ('planning', 'scheduled', 'in_service') THEN
    RAISE EXCEPTION 'Work is scheduled after the customer''s approval, while the job card is open';
  END IF;
  IF prob.approval <> 'approved' OR prob.status <> 'open' THEN RAISE EXCEPTION 'Only approved, open problems are scheduled'; END IF;
  IF NOT EXISTS (SELECT 1 FROM vs_technicians WHERE id = p_technician AND active) THEN
    RAISE EXCEPTION 'Pick an active technician';
  END IF;
  IF p_start IS NULL OR p_end IS NULL OR p_end < p_start THEN RAISE EXCEPTION 'Enter the planned start (the end follows from the estimate)'; END IF;
  IF prob.spares_state IN ('not_checked', 'to_order') THEN
    RAISE EXCEPTION 'Check or order the spares first; work is scheduled once they are in hand or have an expected date';
  END IF;
  IF prob.spares_state = 'ordered' AND p_start < prob.spares_eta THEN
    RAISE EXCEPTION 'The spares are expected %; plan the work after that', to_char(prob.spares_eta AT TIME ZONE 'Asia/Kolkata', 'DD Mon HH24:MI');
  END IF;
  IF prob.outsourced AND prob.outsource_returned_at IS NULL THEN
    IF prob.outsource_sent_at IS NULL THEN RAISE EXCEPTION 'Send the work to the vendor first; it is scheduled once it has a due date'; END IF;
    IF p_start < prob.outsource_due_at THEN
      RAISE EXCEPTION 'The vendor is due back %; plan the work after that', to_char(prob.outsource_due_at AT TIME ZONE 'Asia/Kolkata', 'DD Mon HH24:MI');
    END IF;
  END IF;
  PERFORM set_config('vehicle_service.schedule', 'on', TRUE);
  UPDATE vs_job_card_problems SET technician_id = p_technician, planned_start_at = p_start, planned_end_at = p_end WHERE id = prob.id;
  PERFORM set_config('vehicle_service.schedule', 'off', TRUE);
  PERFORM vs_job_card_follow_schedule(card.id);
END;
$$;

CREATE FUNCTION "vs_unschedule_problem" ("p_problem" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  prob vs_job_card_problems%ROWTYPE;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to schedule work';
  END IF;
  SELECT * INTO prob FROM vs_job_card_problems WHERE id = p_problem FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Problem not found'; END IF;
  PERFORM set_config('vehicle_service.schedule', 'on', TRUE);
  UPDATE vs_job_card_problems SET planned_start_at = NULL, planned_end_at = NULL WHERE id = prob.id;
  PERFORM set_config('vehicle_service.schedule', 'off', TRUE);
  PERFORM vs_job_card_follow_schedule(prob.job_card_id);
END;
$$;

-- ---------------------------------------------------------------------------------------------
-- Stage starts: one running stage per technician; the first stage moves Scheduled -> In service.
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION "vs_job_card_stage_logs_wip_limit" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  other_card text;
  tech_name text;
BEGIN
  IF NEW.technician_id IS NULL OR NEW.ended_at IS NOT NULL THEN RETURN NEW; END IF;
  SELECT jc.job_card_no INTO other_card
    FROM vs_job_card_stage_logs l JOIN vs_job_cards jc ON jc.id = l.job_card_id
   WHERE l.technician_id = NEW.technician_id AND l.ended_at IS NULL AND l.id <> NEW.id
   LIMIT 1;
  IF other_card IS NOT NULL THEN
    SELECT name INTO tech_name FROM vs_technicians WHERE id = NEW.technician_id;
    RAISE EXCEPTION '% already has a stage running on %; stop it before starting another', COALESCE(tech_name, 'This technician'), other_card;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "vs_job_card_stage_logs_wip_limit" BEFORE INSERT OR UPDATE OF technician_id, ended_at ON "vs_job_card_stage_logs"
  FOR EACH ROW EXECUTE FUNCTION "vs_job_card_stage_logs_wip_limit"();

CREATE FUNCTION "vs_job_card_stage_logs_start_service" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  phases text[];
  pos integer;
  n integer;
BEGIN
  SELECT * INTO card FROM vs_job_cards WHERE id = NEW.job_card_id FOR UPDATE;
  IF card.status <> 'open' OR card.phase <> 'scheduled' THEN RETURN NULL; END IF;
  SELECT t.phases INTO phases FROM vs_service_types t WHERE t.id = card.service_type_id;
  pos := array_position(phases, 'scheduled');
  IF pos IS NULL OR phases[pos + 1] IS DISTINCT FROM 'in_service' THEN RETURN NULL; END IF;
  n := vs_job_card_not_ready(card.id);
  IF n > 0 THEN
    RAISE EXCEPTION 'Not ready to start: % problem(s) still wait for spares, outsourced work or the customer''s decision', n;
  END IF;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards SET phase = 'in_service' WHERE id = card.id;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
  RETURN NULL;
END;
$$;
CREATE TRIGGER "vs_job_card_stage_logs_start_service" AFTER INSERT ON "vs_job_card_stage_logs"
  FOR EACH ROW EXECUTE FUNCTION "vs_job_card_stage_logs_start_service"();

REVOKE ALL ON FUNCTION vs_job_card_problems_schedule_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION vs_job_card_stage_logs_wip_limit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION vs_job_card_stage_logs_start_service() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION vs_job_card_follow_schedule(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION vs_schedule_problem(uuid, uuid, timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_schedule_problem(uuid, uuid, timestamptz, timestamptz) TO authenticated, service_role;
REVOKE ALL ON FUNCTION vs_unschedule_problem(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_unschedule_problem(uuid) TO authenticated, service_role;
