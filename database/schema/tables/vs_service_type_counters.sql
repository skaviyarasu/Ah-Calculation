-- atlas:import vs_service_types.sql

-- create "vs_service_type_counters" table
CREATE TABLE "vs_service_type_counters" (
  "service_type_id" uuid NOT NULL,
  "year" integer NOT NULL,
  "last_no" integer NOT NULL DEFAULT 0,
  PRIMARY KEY ("service_type_id", "year"),
  CONSTRAINT "vs_service_type_counters_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "vs_service_types" ("id") ON UPDATE NO ACTION ON DELETE CASCADE
);
-- set comment to table: "vs_service_type_counters"
COMMENT ON TABLE "vs_service_type_counters" IS 'Last job card number per service type and year; written only by vs_job_cards_before_insert (no policies).';
-- enable row-level security for "vs_service_type_counters" table
ALTER TABLE "vs_service_type_counters" ENABLE ROW LEVEL SECURITY;
