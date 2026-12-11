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
  CONSTRAINT "vs_service_types_phases_check" CHECK ((cardinality(phases) > 0) AND (phases <@ ARRAY['inspection'::text, 'quotation'::text, 'planning'::text, 'scheduled'::text, 'in_service'::text]))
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
-- enable row-level security for "vs_service_types" table
ALTER TABLE "vs_service_types" ENABLE ROW LEVEL SECURITY;
