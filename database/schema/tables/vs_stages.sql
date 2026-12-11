-- atlas:import vs_service_types.sql

-- create "vs_stages" table
CREATE TABLE "vs_stages" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "sort_order" integer NOT NULL DEFAULT 0,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "service_type_id" uuid NOT NULL,
  "standard_minutes" numeric NULL,
  "technician_stage" boolean NOT NULL DEFAULT false,
  "inspection_stage" boolean NOT NULL DEFAULT false,
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_stages_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "vs_service_types" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_stages_standard_minutes_check" CHECK ((standard_minutes IS NULL) OR (standard_minutes > (0)::numeric))
);
-- create index "vs_stages_name_idx" to table: "vs_stages"
CREATE UNIQUE INDEX "vs_stages_name_idx" ON "vs_stages" ("service_type_id", (lower(name)));
-- create index "vs_stages_inspection_idx" to table: "vs_stages"
CREATE UNIQUE INDEX "vs_stages_inspection_idx" ON "vs_stages" ("service_type_id") WHERE inspection_stage;
-- enable row-level security for "vs_stages" table
ALTER TABLE "vs_stages" ENABLE ROW LEVEL SECURITY;
-- set comment to column: "technician_stage" on table: "vs_stages"
COMMENT ON COLUMN "vs_stages"."technician_stage" IS 'A stage the technician runs on a problem (shown on My work, KAN-106).';
-- set comment to column: "inspection_stage" on table: "vs_stages"
COMMENT ON COLUMN "vs_stages"."inspection_stage" IS 'The stage that times the job card''s inspection (one per service type, KAN-110).';
