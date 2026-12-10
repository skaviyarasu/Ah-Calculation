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
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_stages_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "vs_service_types" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_stages_standard_minutes_check" CHECK ((standard_minutes IS NULL) OR (standard_minutes > (0)::numeric))
);
-- create index "vs_stages_name_idx" to table: "vs_stages"
CREATE UNIQUE INDEX "vs_stages_name_idx" ON "vs_stages" ("service_type_id", (lower(name)));
-- enable row-level security for "vs_stages" table
ALTER TABLE "vs_stages" ENABLE ROW LEVEL SECURITY;
