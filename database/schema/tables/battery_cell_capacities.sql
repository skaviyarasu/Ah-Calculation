-- atlas:import battery_optimization_jobs.sql

-- create "battery_cell_capacities" table
CREATE TABLE "battery_cell_capacities" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "optimization_job_id" uuid NOT NULL,
  "series_index" integer NOT NULL,
  "parallel_index" integer NOT NULL,
  "capacity_mah" numeric NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "voltage" numeric NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "battery_cell_capacities_optimization_job_id_fkey" FOREIGN KEY ("optimization_job_id") REFERENCES "battery_optimization_jobs" ("id") ON UPDATE NO ACTION ON DELETE CASCADE
);
-- create index "battery_cell_capacities_job_id_idx" to table: "battery_cell_capacities"
CREATE INDEX "battery_cell_capacities_job_id_idx" ON "battery_cell_capacities" ("optimization_job_id");
-- create index "battery_cell_capacities_position_idx" to table: "battery_cell_capacities"
CREATE INDEX "battery_cell_capacities_position_idx" ON "battery_cell_capacities" ("series_index", "parallel_index");
-- set comment to column: "voltage" on table: "battery_cell_capacities"
COMMENT ON COLUMN "battery_cell_capacities"."voltage" IS 'Recorded cell voltage (volts) for each AH measurement.';
-- enable row-level security for "battery_cell_capacities" table
ALTER TABLE "battery_cell_capacities" ENABLE ROW LEVEL SECURITY;
