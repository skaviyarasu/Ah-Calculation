-- KAN-95: service time tracking. Targets (standard minutes per stage, a time limit per phase,
-- estimated hours per problem, a tolerance per service type), a phase history, and deviations
-- (stage / problem / phase / delivery) that need a reason before the job card can be closed.

-- Targets ---------------------------------------------------------------------------------

ALTER TABLE "vs_stages"
  ADD COLUMN "standard_minutes" numeric NULL,
  ADD CONSTRAINT "vs_stages_standard_minutes_check" CHECK ((standard_minutes IS NULL) OR (standard_minutes > (0)::numeric));

ALTER TABLE "vs_service_types"
  ADD COLUMN "deviation_tolerance_pct" numeric NOT NULL DEFAULT 10,
  ADD CONSTRAINT "vs_service_types_deviation_tolerance_pct_check" CHECK ((deviation_tolerance_pct >= (0)::numeric) AND (deviation_tolerance_pct <= (100)::numeric));

ALTER TABLE "vs_job_card_problems"
  ADD COLUMN "estimated_hours" numeric NULL,
  ADD CONSTRAINT "vs_job_card_problems_estimated_hours_check" CHECK ((estimated_hours IS NULL) OR (estimated_hours > (0)::numeric));

-- Existing problems take their problem type's standard hours as their estimate.
UPDATE vs_job_card_problems p SET estimated_hours = t.standard_hours
  FROM vs_problem_types t
  WHERE t.id = p.problem_type_id AND p.estimated_hours IS NULL AND t.standard_hours > 0;

-- create "vs_phase_limits" table
CREATE TABLE "vs_phase_limits" (
  "service_type_id" uuid NOT NULL,
  "phase" text NOT NULL,
  "limit_hours" numeric NOT NULL,
  PRIMARY KEY ("service_type_id", "phase"),
  CONSTRAINT "vs_phase_limits_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "vs_service_types" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_phase_limits_limit_hours_check" CHECK (limit_hours > (0)::numeric),
  CONSTRAINT "vs_phase_limits_phase_check" CHECK (phase = ANY (ARRAY['inspection'::text, 'quotation'::text, 'planning'::text, 'scheduled'::text, 'in_service'::text]))
);
COMMENT ON TABLE "vs_phase_limits" IS 'Longest a job card should stay in a phase, per service type (clock hours). A phase with no row has no limit.';
ALTER TABLE "vs_phase_limits" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Phase limits readable" ON "vs_phase_limits" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
CREATE POLICY "Phase limits managed" ON "vs_phase_limits" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));

-- Phase history ---------------------------------------------------------------------------

-- create "vs_job_card_phase_log" table
CREATE TABLE "vs_job_card_phase_log" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "phase" text NOT NULL,
  "entered_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "left_at" timestamptz NULL,
  "entered_by" uuid NULL DEFAULT auth.uid(),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_phase_log_entered_by_fkey" FOREIGN KEY ("entered_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_phase_log_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_phase_log_left_after_entered" CHECK ((left_at IS NULL) OR (left_at >= entered_at)),
  CONSTRAINT "vs_job_card_phase_log_phase_check" CHECK (phase = ANY (ARRAY['inspection'::text, 'quotation'::text, 'planning'::text, 'scheduled'::text, 'in_service'::text]))
);
CREATE INDEX "vs_job_card_phase_log_card_idx" ON "vs_job_card_phase_log" ("job_card_id", "entered_at");
CREATE UNIQUE INDEX "vs_job_card_phase_log_open_idx" ON "vs_job_card_phase_log" ("job_card_id") WHERE (left_at IS NULL);
COMMENT ON TABLE "vs_job_card_phase_log" IS 'When an open job card entered and left each phase. Written only by vs_job_cards_track_phase (no write policies).';
ALTER TABLE "vs_job_card_phase_log" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Phase log readable" ON "vs_job_card_phase_log" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

-- Open job cards start their history now (when they entered the current phase is unknown).
INSERT INTO vs_job_card_phase_log (job_card_id, phase, entered_at, entered_by)
  SELECT id, phase, timezone('utc', now()), NULL FROM vs_job_cards WHERE status = 'open';

-- Deviations ------------------------------------------------------------------------------

-- create "vs_deviation_reasons" table
CREATE TABLE "vs_deviation_reasons" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "sort_order" integer NOT NULL DEFAULT 0,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_deviation_reasons_name_check" CHECK (btrim(name) <> ''::text)
);
CREATE UNIQUE INDEX "vs_deviation_reasons_name_idx" ON "vs_deviation_reasons" ((lower(name)));
COMMENT ON TABLE "vs_deviation_reasons" IS 'Reasons offered when explaining a deviation from the planned time.';
ALTER TABLE "vs_deviation_reasons" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Deviation reasons readable" ON "vs_deviation_reasons" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
CREATE POLICY "Deviation reasons managed" ON "vs_deviation_reasons" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));

INSERT INTO vs_deviation_reasons (name, sort_order) VALUES
  ('Spares not available', 10),
  ('Customer approval delay', 20),
  ('Additional problem found', 30),
  ('Technician unavailable', 40),
  ('Rework', 50),
  ('Vendor delay', 60),
  ('Underestimated', 70),
  ('Other', 80)
ON CONFLICT DO NOTHING;

-- create "vs_job_card_deviations" table
CREATE TABLE "vs_job_card_deviations" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "kind" text NOT NULL,
  "stage_id" uuid NULL,
  "problem_id" uuid NULL,
  "phase" text NULL,
  "planned_minutes" numeric NOT NULL,
  "actual_minutes" numeric NOT NULL,
  "over_minutes" numeric NULL GENERATED ALWAYS AS (actual_minutes - planned_minutes) STORED,
  "detected_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "reason_id" uuid NULL,
  "note" text NULL,
  "explained_by" uuid NULL,
  "explained_at" timestamptz NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_deviations_subject_key" UNIQUE NULLS NOT DISTINCT ("job_card_id", "kind", "stage_id", "problem_id", "phase"),
  CONSTRAINT "vs_job_card_deviations_explained_by_fkey" FOREIGN KEY ("explained_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_deviations_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_deviations_problem_id_fkey" FOREIGN KEY ("problem_id") REFERENCES "vs_job_card_problems" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_deviations_reason_id_fkey" FOREIGN KEY ("reason_id") REFERENCES "vs_deviation_reasons" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_job_card_deviations_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "vs_stages" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_deviations_explained_check" CHECK (((reason_id IS NULL) AND (explained_at IS NULL)) OR ((reason_id IS NOT NULL) AND (explained_at IS NOT NULL) AND (note IS NOT NULL) AND (btrim(note) <> ''::text))),
  CONSTRAINT "vs_job_card_deviations_kind_check" CHECK (((kind = 'stage'::text) AND (stage_id IS NOT NULL) AND (phase IS NULL)) OR ((kind = 'problem'::text) AND (problem_id IS NOT NULL) AND (stage_id IS NULL) AND (phase IS NULL)) OR ((kind = 'phase'::text) AND (phase IS NOT NULL) AND (stage_id IS NULL) AND (problem_id IS NULL)) OR ((kind = 'delivery'::text) AND (stage_id IS NULL) AND (problem_id IS NULL) AND (phase IS NULL)))
);
CREATE INDEX "vs_job_card_deviations_detected_idx" ON "vs_job_card_deviations" ("detected_at");
CREATE INDEX "vs_job_card_deviations_problem_idx" ON "vs_job_card_deviations" ("problem_id");
CREATE INDEX "vs_job_card_deviations_reason_idx" ON "vs_job_card_deviations" ("reason_id");
CREATE INDEX "vs_job_card_deviations_stage_idx" ON "vs_job_card_deviations" ("stage_id");
COMMENT ON TABLE "vs_job_card_deviations" IS 'Times a job card went past its plan (stage standard, problem estimate, phase limit, delivery promise). Kept up to date by vs_refresh_job_card_deviations; the reason is given with vs_explain_deviation.';
ALTER TABLE "vs_job_card_deviations" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Deviations readable" ON "vs_job_card_deviations" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

-- Detection -------------------------------------------------------------------------------

-- What is over plan on a job card right now. Only finished stage logs and finished phase visits
-- count; stage, problem and phase targets allow the service type's tolerance, delivery doesn't.
CREATE FUNCTION "vs_job_card_deviation_candidates" ("p_job_card" uuid) RETURNS TABLE ("kind" text, "stage_id" uuid, "problem_id" uuid, "phase" text, "planned_minutes" numeric, "actual_minutes" numeric) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
  WITH card AS (
    SELECT jc.id, jc.service_type_id, jc.received_at, jc.delivered_at,
           COALESCE(jc.revised_delivery_at, jc.expected_delivery_at) AS promise,
           1 + st.deviation_tolerance_pct / 100.0 AS factor
      FROM vs_job_cards jc JOIN vs_service_types st ON st.id = jc.service_type_id
     WHERE jc.id = p_job_card
  ),
  stage_time AS (
    SELECT l.stage_id, l.problem_id, sum(l.minutes) AS actual
      FROM vs_job_card_stage_logs l
     WHERE l.job_card_id = p_job_card AND l.ended_at IS NOT NULL
     GROUP BY l.stage_id, l.problem_id
  ),
  problem_time AS (
    SELECT l.problem_id, sum(l.minutes) AS actual
      FROM vs_job_card_stage_logs l
     WHERE l.job_card_id = p_job_card AND l.ended_at IS NOT NULL AND l.problem_id IS NOT NULL
     GROUP BY l.problem_id
  ),
  phase_time AS (
    SELECT pl.phase, sum(EXTRACT(epoch FROM (pl.left_at - pl.entered_at)) / 60) AS actual
      FROM vs_job_card_phase_log pl
     WHERE pl.job_card_id = p_job_card AND pl.left_at IS NOT NULL
     GROUP BY pl.phase
  )
  SELECT 'stage'::text, s.id, t.problem_id, NULL::text, s.standard_minutes, round(t.actual, 1)
    FROM stage_time t JOIN vs_stages s ON s.id = t.stage_id CROSS JOIN card
   WHERE s.standard_minutes IS NOT NULL AND t.actual > s.standard_minutes * card.factor
  UNION ALL
  SELECT 'problem'::text, NULL::uuid, p.id, NULL::text, round(p.estimated_hours * 60, 1), round(t.actual, 1)
    FROM problem_time t JOIN vs_job_card_problems p ON p.id = t.problem_id CROSS JOIN card
   WHERE p.estimated_hours IS NOT NULL AND t.actual > p.estimated_hours * 60 * card.factor
  UNION ALL
  SELECT 'phase'::text, NULL::uuid, NULL::uuid, t.phase, round(lim.limit_hours * 60, 1), round(t.actual, 1)
    FROM phase_time t CROSS JOIN card
    JOIN vs_phase_limits lim ON lim.service_type_id = card.service_type_id AND lim.phase = t.phase
   WHERE t.actual > lim.limit_hours * 60 * card.factor
  UNION ALL
  SELECT 'delivery'::text, NULL::uuid, NULL::uuid, NULL::text,
         round(EXTRACT(epoch FROM (card.promise - card.received_at)) / 60, 1),
         round(EXTRACT(epoch FROM (card.delivered_at - card.received_at)) / 60, 1)
    FROM card
   WHERE card.delivered_at IS NOT NULL AND card.promise IS NOT NULL AND card.delivered_at > card.promise;
$$;

-- Brings a job card's deviations in line with its candidates: new ones are added, existing ones
-- get the latest times (keeping their reason), and ones no longer over plan are removed.
CREATE FUNCTION "vs_refresh_job_card_deviations" ("p_job_card" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  INSERT INTO vs_job_card_deviations (job_card_id, kind, stage_id, problem_id, phase, planned_minutes, actual_minutes)
  SELECT p_job_card, c.kind, c.stage_id, c.problem_id, c.phase, c.planned_minutes, c.actual_minutes
    FROM vs_job_card_deviation_candidates(p_job_card) c
  ON CONFLICT (job_card_id, kind, stage_id, problem_id, phase)
  DO UPDATE SET planned_minutes = EXCLUDED.planned_minutes, actual_minutes = EXCLUDED.actual_minutes;

  DELETE FROM vs_job_card_deviations d
   WHERE d.job_card_id = p_job_card
     AND NOT EXISTS (
       SELECT 1 FROM vs_job_card_deviation_candidates(p_job_card) c
        WHERE c.kind = d.kind AND c.stage_id IS NOT DISTINCT FROM d.stage_id
          AND c.problem_id IS NOT DISTINCT FROM d.problem_id AND c.phase IS NOT DISTINCT FROM d.phase);
END;
$$;

-- Phase history and deviation refresh when a job card is created or changes phase, status or dates.
CREATE FUNCTION "vs_job_cards_track_phase" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  at TIMESTAMPTZ := timezone('utc', now());
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO vs_job_card_phase_log (job_card_id, phase, entered_at) VALUES (NEW.id, NEW.phase, NEW.created_at);
    RETURN NULL;
  END IF;

  IF OLD.status = 'open' AND NEW.status <> 'open' THEN
    UPDATE vs_job_card_phase_log SET left_at = at WHERE job_card_id = NEW.id AND left_at IS NULL;
  ELSIF OLD.status <> 'open' AND NEW.status = 'open' THEN
    INSERT INTO vs_job_card_phase_log (job_card_id, phase, entered_at) VALUES (NEW.id, NEW.phase, at);
  ELSIF NEW.status = 'open' AND NEW.phase IS DISTINCT FROM OLD.phase THEN
    UPDATE vs_job_card_phase_log SET left_at = at WHERE job_card_id = NEW.id AND left_at IS NULL;
    INSERT INTO vs_job_card_phase_log (job_card_id, phase, entered_at) VALUES (NEW.id, NEW.phase, at);
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status OR NEW.phase IS DISTINCT FROM OLD.phase
     OR NEW.delivered_at IS DISTINCT FROM OLD.delivered_at
     OR NEW.expected_delivery_at IS DISTINCT FROM OLD.expected_delivery_at
     OR NEW.revised_delivery_at IS DISTINCT FROM OLD.revised_delivery_at THEN
    PERFORM vs_refresh_job_card_deviations(NEW.id);
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER "vs_job_cards_track_phase" AFTER INSERT OR UPDATE ON "vs_job_cards" FOR EACH ROW EXECUTE FUNCTION "vs_job_cards_track_phase"();

CREATE FUNCTION "vs_job_card_stage_logs_after_write" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  PERFORM vs_refresh_job_card_deviations(COALESCE(NEW.job_card_id, OLD.job_card_id));
  RETURN NULL;
END;
$$;
CREATE TRIGGER "vs_job_card_stage_logs_after_write" AFTER INSERT OR DELETE OR UPDATE ON "vs_job_card_stage_logs" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_stage_logs_after_write"();

-- New problems default their estimate from the problem type; a changed estimate is re-checked.
CREATE FUNCTION "vs_job_card_problems_default_estimate" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.estimated_hours IS NULL AND NEW.problem_type_id IS NOT NULL THEN
    SELECT NULLIF(t.standard_hours, 0) INTO NEW.estimated_hours FROM vs_problem_types t WHERE t.id = NEW.problem_type_id;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "vs_job_card_problems_default_estimate" BEFORE INSERT ON "vs_job_card_problems" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_problems_default_estimate"();

CREATE FUNCTION "vs_job_card_problems_after_estimate" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  PERFORM vs_refresh_job_card_deviations(NEW.job_card_id);
  RETURN NULL;
END;
$$;
CREATE TRIGGER "vs_job_card_problems_after_estimate" AFTER UPDATE OF "estimated_hours" ON "vs_job_card_problems" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_problems_after_estimate"();

-- Explaining ------------------------------------------------------------------------------

CREATE FUNCTION "vs_explain_deviation" ("p_deviation" uuid, "p_reason" uuid, "p_note" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  dev vs_job_card_deviations%ROWTYPE;
BEGIN
  IF NOT (vehicle_service_can('manage_job_cards') OR vehicle_service_can('record_job_charges')) THEN
    RAISE EXCEPTION 'You are not allowed to explain deviations';
  END IF;
  SELECT * INTO dev FROM vs_job_card_deviations WHERE id = p_deviation FOR UPDATE;
  IF dev.id IS NULL THEN RAISE EXCEPTION 'Deviation not found'; END IF;
  IF vs_job_card_status(dev.job_card_id) = 'closed' THEN
    RAISE EXCEPTION 'The job card is closed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM vs_deviation_reasons WHERE id = p_reason AND active) THEN
    RAISE EXCEPTION 'Pick a reason';
  END IF;
  IF p_note IS NULL OR btrim(p_note) = '' THEN
    RAISE EXCEPTION 'Add a note explaining the deviation';
  END IF;
  UPDATE vs_job_card_deviations
     SET reason_id = p_reason, note = btrim(p_note), explained_by = auth.uid(), explained_at = timezone('utc', now())
   WHERE id = p_deviation;
END;
$$;

-- vs_close_job_card: every deviation needs a reason first.
CREATE OR REPLACE FUNCTION "vs_close_job_card" ("p_job_card" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  current_status TEXT;
  unexplained INTEGER;
BEGIN
  IF NOT vehicle_service_can('record_job_charges') THEN
    RAISE EXCEPTION 'You are not allowed to close job cards';
  END IF;
  SELECT status INTO current_status FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF current_status IS NULL THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF current_status <> 'completed' THEN RAISE EXCEPTION 'Only a completed job card can be closed (it is %)', current_status; END IF;
  PERFORM vs_refresh_job_card_deviations(p_job_card);
  SELECT count(*) INTO unexplained FROM vs_job_card_deviations WHERE job_card_id = p_job_card AND reason_id IS NULL;
  IF unexplained > 0 THEN
    RAISE EXCEPTION 'Give a reason for every deviation before closing (% without a reason)', unexplained;
  END IF;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards SET status = 'closed', closed_at = timezone('utc', now()), closed_by = auth.uid()
    WHERE id = p_job_card;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;

-- Privileges: internal functions are not callable by users; vs_explain_deviation is.
REVOKE ALL ON FUNCTION vs_job_card_deviation_candidates(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION vs_refresh_job_card_deviations(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION vs_job_cards_track_phase() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION vs_job_card_stage_logs_after_write() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION vs_job_card_problems_after_estimate() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION vs_job_card_deviation_candidates(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION vs_refresh_job_card_deviations(uuid) TO service_role;
REVOKE ALL ON FUNCTION vs_explain_deviation(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_explain_deviation(uuid, uuid, text) TO authenticated, service_role;
