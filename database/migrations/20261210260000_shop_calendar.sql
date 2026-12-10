-- KAN-100: shop calendar. Opening hours per weekday (with an optional break), holidays and a time
-- zone; one default calendar for all branches, and optional branch calendars that replace it.
-- Phase limits now count working time only (vs_working_minutes in the deviation check).
-- Read with view_job_cards; changed with manage_service_setup.

-- create "vs_shop_calendars" table
CREATE TABLE "vs_shop_calendars" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "branch_id" uuid NULL,
  "time_zone" text NOT NULL DEFAULT 'Asia/Kolkata',
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_shop_calendars_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches" ("id") ON UPDATE NO ACTION ON DELETE CASCADE
);
CREATE UNIQUE INDEX "vs_shop_calendars_branch_key" ON "vs_shop_calendars" ("branch_id") NULLS NOT DISTINCT;
COMMENT ON TABLE "vs_shop_calendars" IS 'Shop calendars: branch_id NULL is the default for all branches; a branch calendar replaces it for that branch.';
ALTER TABLE "vs_shop_calendars" ENABLE ROW LEVEL SECURITY;

-- create "vs_shop_hours" table
CREATE TABLE "vs_shop_hours" (
  "calendar_id" uuid NOT NULL,
  "weekday" smallint NOT NULL,
  "opens" time NOT NULL,
  "closes" time NOT NULL,
  "break_start" time NULL,
  "break_end" time NULL,
  PRIMARY KEY ("calendar_id", "weekday"),
  CONSTRAINT "vs_shop_hours_calendar_id_fkey" FOREIGN KEY ("calendar_id") REFERENCES "vs_shop_calendars" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_shop_hours_weekday_check" CHECK ((weekday >= 1) AND (weekday <= 7)),
  CONSTRAINT "vs_shop_hours_times_check" CHECK (closes > opens),
  CONSTRAINT "vs_shop_hours_break_check" CHECK (((break_start IS NULL) AND (break_end IS NULL)) OR ((break_start >= opens) AND (break_end > break_start) AND (break_end <= closes)))
);
COMMENT ON TABLE "vs_shop_hours" IS 'Opening hours per ISO weekday (1 = Monday .. 7 = Sunday). No row = closed that day.';
ALTER TABLE "vs_shop_hours" ENABLE ROW LEVEL SECURITY;

-- create "vs_shop_holidays" table
CREATE TABLE "vs_shop_holidays" (
  "calendar_id" uuid NOT NULL,
  "holiday" date NOT NULL,
  "name" text NOT NULL,
  PRIMARY KEY ("calendar_id", "holiday"),
  CONSTRAINT "vs_shop_holidays_calendar_id_fkey" FOREIGN KEY ("calendar_id") REFERENCES "vs_shop_calendars" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_shop_holidays_name_check" CHECK (btrim(name) <> ''::text)
);
COMMENT ON TABLE "vs_shop_holidays" IS 'Dates the shop is closed.';
ALTER TABLE "vs_shop_holidays" ENABLE ROW LEVEL SECURITY;

-- The default calendar stays; the time zone must be a real one.
CREATE FUNCTION "vs_shop_calendars_before_write" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.branch_id IS NULL THEN RAISE EXCEPTION 'The default shop calendar can''t be deleted'; END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.branch_id IS DISTINCT FROM OLD.branch_id THEN
    RAISE EXCEPTION 'A calendar can''t move to another branch';
  END IF;
  BEGIN
    PERFORM now() AT TIME ZONE NEW.time_zone;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Unknown time zone: %', NEW.time_zone;
  END;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "vs_shop_calendars_before_write" BEFORE INSERT OR UPDATE OR DELETE ON "vs_shop_calendars" FOR EACH ROW EXECUTE FUNCTION "vs_shop_calendars_before_write"();

CREATE POLICY "Shop calendars readable" ON "vs_shop_calendars" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
CREATE POLICY "Shop calendars managed" ON "vs_shop_calendars" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));
CREATE POLICY "Shop hours readable" ON "vs_shop_hours" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
CREATE POLICY "Shop hours managed" ON "vs_shop_hours" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));
CREATE POLICY "Shop holidays readable" ON "vs_shop_holidays" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
CREATE POLICY "Shop holidays managed" ON "vs_shop_holidays" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));

-- Default calendar: 9:00–18:00 Monday to Saturday, Sunday closed.
INSERT INTO vs_shop_calendars (branch_id) VALUES (NULL);
INSERT INTO vs_shop_hours (calendar_id, weekday, opens, closes)
SELECT c.id, d, '09:00', '18:00' FROM vs_shop_calendars c CROSS JOIN generate_series(1, 6) AS d WHERE c.branch_id IS NULL;

-- Working minutes between two times for a branch (its own calendar, else the default):
-- open hours minus the break, skipping closed weekdays and holidays.
CREATE FUNCTION "vs_working_minutes" ("p_branch" uuid, "p_from" timestamptz, "p_to" timestamptz) RETURNS numeric LANGUAGE sql STABLE SET "search_path" = public AS $$
WITH cal AS (
    SELECT c.id, c.time_zone FROM vs_shop_calendars c
     WHERE c.branch_id = p_branch OR c.branch_id IS NULL
     ORDER BY c.branch_id NULLS LAST LIMIT 1
  ),
  days AS (
    SELECT cal.id AS calendar_id, cal.time_zone, d::date AS day
      FROM cal, generate_series((p_from AT TIME ZONE cal.time_zone)::date, (p_to AT TIME ZONE cal.time_zone)::date, interval '1 day') AS d
     WHERE p_to > p_from
  ),
  windows AS (
    SELECT (days.day + h.opens) AT TIME ZONE days.time_zone AS w_start,
           (days.day + h.closes) AT TIME ZONE days.time_zone AS w_end,
           (days.day + h.break_start) AT TIME ZONE days.time_zone AS b_start,
           (days.day + h.break_end) AT TIME ZONE days.time_zone AS b_end
      FROM days
      JOIN vs_shop_hours h ON h.calendar_id = days.calendar_id AND h.weekday = EXTRACT(isodow FROM days.day)
     WHERE NOT EXISTS (SELECT 1 FROM vs_shop_holidays x WHERE x.calendar_id = days.calendar_id AND x.holiday = days.day)
  )
  SELECT COALESCE(round(sum(
           GREATEST(0, EXTRACT(epoch FROM (LEAST(p_to, w_end) - GREATEST(p_from, w_start))) / 60)
           - CASE WHEN b_start IS NULL THEN 0 ELSE GREATEST(0, EXTRACT(epoch FROM (LEAST(p_to, b_end) - GREATEST(p_from, b_start))) / 60) END
         ), 1), 0)
    FROM windows;
$$;
COMMENT ON FUNCTION "vs_working_minutes" (uuid, timestamptz, timestamptz) IS 'Shop working minutes between two times for a branch (its calendar, else the default).';

-- Phase time now counts working minutes only.
CREATE OR REPLACE FUNCTION "vs_job_card_deviation_candidates" ("p_job_card" uuid) RETURNS TABLE ("kind" text, "stage_id" uuid, "problem_id" uuid, "phase" text, "planned_minutes" numeric, "actual_minutes" numeric) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
WITH card AS (
    SELECT jc.id, jc.service_type_id, jc.branch_id, jc.received_at, jc.delivered_at,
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
    SELECT pl.phase, sum(vs_working_minutes(card.branch_id, pl.entered_at, pl.left_at)) AS actual
      FROM vs_job_card_phase_log pl CROSS JOIN card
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

REVOKE ALL ON FUNCTION vs_working_minutes(uuid, timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_working_minutes(uuid, timestamptz, timestamptz) TO authenticated, service_role;
REVOKE ALL ON FUNCTION vs_shop_calendars_before_write() FROM PUBLIC, anon, authenticated;

-- Recalculate phase deviations already recorded on cards that are not closed.
SELECT vs_refresh_job_card_deviations(jc.id)
  FROM vs_job_cards jc
 WHERE jc.status <> 'closed' AND EXISTS (SELECT 1 FROM vs_job_card_deviations d WHERE d.job_card_id = jc.id AND d.kind = 'phase');
