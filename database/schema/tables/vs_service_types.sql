-- create "vs_service_types" table
CREATE TABLE "vs_service_types" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "code" text NOT NULL,
  "phases" text[] NOT NULL DEFAULT ARRAY['inspection'::text, 'quotation'::text, 'planning'::text, 'scheduled'::text, 'in_service'::text],
  "needs_vehicle" boolean NOT NULL DEFAULT true,
  "needs_serial" boolean NOT NULL DEFAULT false,
  "sort_order" integer NOT NULL DEFAULT 0,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "deviation_tolerance_pct" numeric NOT NULL DEFAULT 10,
  "labour_rate" numeric(14,2) NULL,
  "labour_gst_pct" numeric(5,2) NOT NULL DEFAULT 18,
  "at_risk_buffer_hours" numeric(5,2) NOT NULL DEFAULT 4,
  "comeback_days" integer NOT NULL DEFAULT 30,
  "follow_up_days" integer NULL DEFAULT 3,
  "skill_min_jobs" integer NOT NULL DEFAULT 3,
  "skill_on_standard_pct" numeric(5,2) NOT NULL DEFAULT 70,
  "skill_first_time_pct" numeric(5,2) NOT NULL DEFAULT 90,
  "skill_period_days" integer NOT NULL DEFAULT 90,
  "spares_at_repair" boolean NOT NULL DEFAULT false,
  "uses_visit_kinds" boolean NOT NULL DEFAULT false,
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_service_types_code_key" UNIQUE ("code"),
  CONSTRAINT "vs_service_types_at_risk_buffer_hours_check" CHECK (at_risk_buffer_hours >= (0)::numeric),
  CONSTRAINT "vs_service_types_code_check" CHECK ((code ~ '^[A-Z]{1,5}$'::text) AND (code <> 'JC'::text)),
  CONSTRAINT "vs_service_types_comeback_days_check" CHECK (comeback_days > 0),
  CONSTRAINT "vs_service_types_deviation_tolerance_pct_check" CHECK ((deviation_tolerance_pct >= (0)::numeric) AND (deviation_tolerance_pct <= (100)::numeric)),
  CONSTRAINT "vs_service_types_follow_up_days_check" CHECK ((follow_up_days IS NULL) OR (follow_up_days > 0)),
  CONSTRAINT "vs_service_types_labour_gst_pct_check" CHECK ((labour_gst_pct >= (0)::numeric) AND (labour_gst_pct <= (100)::numeric)),
  CONSTRAINT "vs_service_types_labour_rate_check" CHECK ((labour_rate IS NULL) OR (labour_rate >= (0)::numeric)),
  CONSTRAINT "vs_service_types_needs_check" CHECK (needs_vehicle OR needs_serial),
  CONSTRAINT "vs_service_types_phases_check" CHECK ((cardinality(phases) > 0) AND (phases <@ ARRAY['inspection'::text, 'quotation'::text, 'planning'::text, 'scheduled'::text, 'in_service'::text])),
  CONSTRAINT "vs_service_types_skill_first_time_pct_check" CHECK ((skill_first_time_pct >= (0)::numeric) AND (skill_first_time_pct <= (100)::numeric)),
  CONSTRAINT "vs_service_types_skill_min_jobs_check" CHECK (skill_min_jobs > 0),
  CONSTRAINT "vs_service_types_skill_on_standard_pct_check" CHECK ((skill_on_standard_pct >= (0)::numeric) AND (skill_on_standard_pct <= (100)::numeric)),
  CONSTRAINT "vs_service_types_skill_period_days_check" CHECK (skill_period_days > 0)
);
-- create index "vs_service_types_name_idx" to table: "vs_service_types"
CREATE UNIQUE INDEX "vs_service_types_name_idx" ON "vs_service_types" ((lower(name)));
-- set comment to table: "vs_service_types"
COMMENT ON TABLE "vs_service_types" IS 'Kinds of job card (vehicle / electronics / battery service): number prefix, phases used, what identifies the item.';
-- set comment to column: "needs_vehicle" on table: "vs_service_types"
COMMENT ON COLUMN "vs_service_types"."needs_vehicle" IS 'The job card needs a vehicle (vs_vehicles).';
-- set comment to column: "needs_serial" on table: "vs_service_types"
COMMENT ON COLUMN "vs_service_types"."needs_serial" IS 'The job card needs a unit (vs_units, identified by its sticker tag).';
-- set comment to column: "labour_rate" on table: "vs_service_types"
COMMENT ON COLUMN "vs_service_types"."labour_rate" IS 'Labour rate per hour used to prefill quoted labour (hours x rate).';
-- set comment to column: "at_risk_buffer_hours" on table: "vs_service_types"
COMMENT ON COLUMN "vs_service_types"."at_risk_buffer_hours" IS 'Priority board: a job card is At risk when its slack (shop working hours) is below this (KAN-92).';
-- set comment to column: "comeback_days" on table: "vs_service_types"
COMMENT ON COLUMN "vs_service_types"."comeback_days" IS 'A repeat problem type on the same vehicle/unit within this many days of delivery is flagged as a possible comeback (KAN-102).';
-- set comment to column: "follow_up_days" on table: "vs_service_types"
COMMENT ON COLUMN "vs_service_types"."follow_up_days" IS 'Days after delivery to follow up with the customer; NULL = no follow-up (KAN-102).';
-- set comment to column: "skill_min_jobs" on table: "vs_service_types"
COMMENT ON COLUMN "vs_service_types"."skill_min_jobs" IS 'Skill matrix (KAN-109): jobs of a problem type a technician must have finished in the period before level 3 can be suggested; fewer = level 1.';
-- set comment to column: "skill_on_standard_pct" on table: "vs_service_types"
COMMENT ON COLUMN "vs_service_types"."skill_on_standard_pct" IS 'Skill matrix (KAN-109): % of timed jobs within standard time plus tolerance needed for a suggested level 3.';
-- set comment to column: "skill_first_time_pct" on table: "vs_service_types"
COMMENT ON COLUMN "vs_service_types"."skill_first_time_pct" IS 'Skill matrix (KAN-109): % of jobs passing the final quality check the first time needed for a suggested level 3.';
-- set comment to column: "skill_period_days" on table: "vs_service_types"
COMMENT ON COLUMN "vs_service_types"."skill_period_days" IS 'Skill matrix (KAN-109): days of work looked at for the suggested level.';
-- set comment to column: "spares_at_repair" on table: "vs_service_types"
COMMENT ON COLUMN "vs_service_types"."spares_at_repair" IS 'Technicians pick spares from the price list during the repair; problems do not wait for a spares check (KAN-123).';
-- set comment to column: "uses_visit_kinds" on table: "vs_service_types"
COMMENT ON COLUMN "vs_service_types"."uses_visit_kinds" IS 'Job cards of this type have a visit kind: general service, problem attending only or field service (KAN-126).';
-- enable row-level security for "vs_service_types" table
ALTER TABLE "vs_service_types" ENABLE ROW LEVEL SECURITY;
