-- KAN-111: technician cost per hour, earnings per day, productive and non-productive hours.
-- Hours available = shop hours minus leave a supervisor records. Non-productive time is recorded by the
-- technician on My work with a reason (TPS: waste to remove, not a mark against the person). Money (cost
-- and earnings) is visible only with view_technician_cost (Admin, Accounts), enforced here.

-- Permission: see technician cost and earnings (Admin and Accounts).
INSERT INTO role_permissions (role, permission, resource, description) VALUES
  ('admin',      'view_technician_cost', 'vehicle_service', 'See and enter technician cost; see technician earnings'),
  ('accountant', 'view_technician_cost', 'vehicle_service', 'See and enter technician cost; see technician earnings')
ON CONFLICT (role, permission, resource) DO NOTHING;

-- Monthly cost per technician, kept forever; the latest row effective on a day is that day's cost.
CREATE TABLE "vs_technician_costs" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "technician_id" uuid NOT NULL,
  "monthly_cost" numeric(12,2) NOT NULL,
  "effective_from" date NOT NULL,
  "note" text NULL,
  "set_by" uuid NULL DEFAULT auth.uid(),
  "set_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_technician_costs_technician_id_fkey" FOREIGN KEY ("technician_id") REFERENCES "vs_technicians" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_technician_costs_monthly_cost_check" CHECK (monthly_cost >= (0)::numeric)
);
CREATE INDEX "vs_technician_costs_technician_idx" ON "vs_technician_costs" ("technician_id", "effective_from", "set_at");
COMMENT ON TABLE "vs_technician_costs" IS 'Technician monthly cost (salary plus benefits, KAN-111). Kept forever: the latest row effective on a day is that day''s cost. Admin and Accounts only.';
ALTER TABLE "vs_technician_costs" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Technician costs readable by Accounts" ON "vs_technician_costs" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_technician_cost'::text));
CREATE POLICY "Technician costs entered by Accounts" ON "vs_technician_costs" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (vehicle_service_can('view_technician_cost'::text) AND (set_by = auth.uid()));

-- Leave and absence days, full or half day; hours available = shop hours minus these.
CREATE TABLE "vs_technician_leave" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "technician_id" uuid NOT NULL,
  "day" date NOT NULL,
  "portion" text NOT NULL DEFAULT 'full',
  "note" text NULL,
  "set_by" uuid NULL DEFAULT auth.uid(),
  "set_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_technician_leave_day_key" UNIQUE ("technician_id", "day"),
  CONSTRAINT "vs_technician_leave_technician_id_fkey" FOREIGN KEY ("technician_id") REFERENCES "vs_technicians" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_technician_leave_portion_check" CHECK (portion = ANY (ARRAY['full'::text, 'half'::text]))
);
COMMENT ON TABLE "vs_technician_leave" IS 'Leave or absence of a technician on a day, full or half (KAN-111). Recorded by a supervisor.';
ALTER TABLE "vs_technician_leave" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Technician leave readable" ON "vs_technician_leave" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
CREATE POLICY "Technician leave recorded" ON "vs_technician_leave" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (vehicle_service_can('manage_job_cards'::text) AND (set_by = auth.uid()));
CREATE POLICY "Technician leave removed" ON "vs_technician_leave" AS PERMISSIVE FOR DELETE TO PUBLIC USING (vehicle_service_can('manage_job_cards'::text));

-- Reasons for non-productive time, set in Service set-up.
CREATE TABLE "vs_non_productive_reasons" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "sort_order" integer NOT NULL DEFAULT 0,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_non_productive_reasons_name_check" CHECK (btrim(name) <> ''::text)
);
COMMENT ON TABLE "vs_non_productive_reasons" IS 'Reasons a technician records for time not on a job (KAN-111), e.g. waiting for a job, training, cleaning.';
ALTER TABLE "vs_non_productive_reasons" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Non-productive reasons managed" ON "vs_non_productive_reasons" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));
CREATE POLICY "Non-productive reasons readable" ON "vs_non_productive_reasons" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
INSERT INTO "vs_non_productive_reasons" (name, sort_order) VALUES
  ('Waiting for a job', 10), ('Waiting for spares or tools', 20), ('Training', 30), ('Cleaning and 5S', 40), ('Meeting', 50);

-- Non-productive activities: started and stopped by the technician on My work (functions below only).
CREATE TABLE "vs_technician_activities" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "technician_id" uuid NOT NULL,
  "reason_id" uuid NOT NULL,
  "note" text NULL,
  "started_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "ended_at" timestamptz NULL,
  "created_by" uuid NULL DEFAULT auth.uid(),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_technician_activities_reason_id_fkey" FOREIGN KEY ("reason_id") REFERENCES "vs_non_productive_reasons" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_technician_activities_technician_id_fkey" FOREIGN KEY ("technician_id") REFERENCES "vs_technicians" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_technician_activities_ended_check" CHECK ((ended_at IS NULL) OR (ended_at >= started_at))
);
CREATE UNIQUE INDEX "vs_technician_activities_running_idx" ON "vs_technician_activities" ("technician_id") WHERE (ended_at IS NULL);
CREATE INDEX "vs_technician_activities_started_idx" ON "vs_technician_activities" ("started_at");
COMMENT ON TABLE "vs_technician_activities" IS 'Non-productive time a technician records with a reason (KAN-111). One running per technician; starting a job stage ends it.';
ALTER TABLE "vs_technician_activities" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Technician activities readable" ON "vs_technician_activities" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

-- Start a non-productive activity: refused while a job stage of mine is running; ends my running activity.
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
COMMENT ON FUNCTION "vs_start_my_activity" IS 'A technician starts non-productive time with a reason on My work (KAN-111).';

-- Stop a running activity: my own, or any with manage_job_cards (a supervisor ends a forgotten one).
CREATE FUNCTION "vs_stop_activity" ("p_activity" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  act record;
BEGIN
  SELECT * INTO act FROM vs_technician_activities WHERE id = p_activity;
  IF NOT FOUND THEN RAISE EXCEPTION 'Activity not found'; END IF;
  IF NOT (vehicle_service_can('manage_job_cards')
          OR (vehicle_service_can('record_own_work') AND act.technician_id = vs_my_technician_id())) THEN
    RAISE EXCEPTION 'You can only stop your own activity';
  END IF;
  IF act.ended_at IS NOT NULL THEN RETURN; END IF;
  UPDATE vs_technician_activities SET ended_at = GREATEST(started_at, timezone('utc', now())) WHERE id = p_activity;
END;
$$;
COMMENT ON FUNCTION "vs_stop_activity" IS 'Stops a running non-productive activity: the technician''s own, or any for a supervisor (KAN-111).';

-- Starting a job stage ends the technician's running non-productive activity (one thing at a time).
CREATE FUNCTION "vs_job_card_stage_logs_end_activity" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NEW.technician_id IS NOT NULL AND NEW.ended_at IS NULL THEN
    UPDATE vs_technician_activities
       SET ended_at = GREATEST(started_at, LEAST(NEW.started_at, timezone('utc', now())))
     WHERE technician_id = NEW.technician_id AND ended_at IS NULL;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "vs_job_card_stage_logs_end_activity" AFTER INSERT OR UPDATE OF "ended_at", "technician_id" ON "vs_job_card_stage_logs" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_stage_logs_end_activity"();

-- Labour billed, shared to the technicians who did the work: each labour line of a delivered job card is
-- split over its problem's finished stage logs by logged time, dated when each log started. A problem
-- with no logs goes to its technician (or none) at delivery. Amounts only with view_technician_cost.
CREATE FUNCTION "vs_technician_labour" ("p_from" timestamptz, "p_to" timestamptz)
RETURNS TABLE ("technician_id" uuid, "worked_at" timestamptz, "hours" numeric, "amount" numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  money boolean := vehicle_service_can('view_technician_cost');
BEGIN
  IF NOT vehicle_service_can('view_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to see technician time';
  END IF;
  RETURN QUERY
  WITH lines AS (
    SELECT l.problem_id, COALESCE(l.hours, 0)::numeric AS hrs, l.amount AS amt, jc.delivered_at
      FROM vs_job_card_labour l JOIN vs_job_cards jc ON jc.id = l.job_card_id
     WHERE jc.delivered_at IS NOT NULL AND jc.delivered_at >= p_from AND jc.received_at < p_to
  ), logs AS (
    SELECT s.problem_id, s.technician_id AS tech, s.started_at,
           EXTRACT(EPOCH FROM (s.ended_at - s.started_at))::numeric AS secs
      FROM vs_job_card_stage_logs s
     WHERE s.problem_id IN (SELECT problem_id FROM lines)
       AND s.technician_id IS NOT NULL AND s.ended_at IS NOT NULL AND s.ended_at > s.started_at
  ), totals AS (
    SELECT problem_id, SUM(secs) AS total FROM logs GROUP BY problem_id
  ), shares AS (
    SELECT g.tech, g.started_at AS at, li.hrs * g.secs / t.total AS hrs, li.amt * g.secs / t.total AS amt
      FROM lines li JOIN logs g ON g.problem_id = li.problem_id JOIN totals t ON t.problem_id = li.problem_id
    UNION ALL
    SELECT p.technician_id, li.delivered_at, li.hrs, li.amt
      FROM lines li JOIN vs_job_card_problems p ON p.id = li.problem_id
     WHERE NOT EXISTS (SELECT 1 FROM totals t WHERE t.problem_id = li.problem_id)
  )
  SELECT s.tech, s.at, ROUND(s.hrs, 2), CASE WHEN money THEN ROUND(s.amt, 2) END
    FROM shares s
   WHERE s.at >= p_from AND s.at < p_to;
END;
$$;
COMMENT ON FUNCTION "vs_technician_labour" IS 'Labour billed on delivered job cards, shared to technicians by logged time and dated by the work, from p_from to before p_to (KAN-111). Amounts are null without view_technician_cost.';

-- Signed-in users only (Atlas does not track GRANT / REVOKE here).
REVOKE ALL ON FUNCTION vs_start_my_activity(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION vs_stop_activity(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION vs_technician_labour(timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_start_my_activity(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION vs_stop_activity(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION vs_technician_labour(timestamptz, timestamptz) TO authenticated, service_role;
