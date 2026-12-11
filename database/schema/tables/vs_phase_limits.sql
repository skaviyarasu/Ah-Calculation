-- atlas:import vs_service_types.sql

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
-- set comment to table: "vs_phase_limits"
COMMENT ON TABLE "vs_phase_limits" IS 'Longest a job card should stay in a phase, per service type, in shop working hours (vs_working_minutes). A phase with no row has no limit.';
-- enable row-level security for "vs_phase_limits" table
ALTER TABLE "vs_phase_limits" ENABLE ROW LEVEL SECURITY;
