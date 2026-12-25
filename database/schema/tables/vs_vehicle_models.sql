-- create "vs_vehicle_models" table
CREATE TABLE "vs_vehicle_models" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_vehicle_models_name_check" CHECK ((length(btrim(name)) >= 1) AND (length(name) <= 120))
);
-- create index "vs_vehicle_models_name_idx" to table: "vs_vehicle_models"
CREATE UNIQUE INDEX "vs_vehicle_models_name_idx" ON "vs_vehicle_models" ((lower(btrim(name))));
-- set comment to table: "vs_vehicle_models"
COMMENT ON TABLE "vs_vehicle_models" IS 'Vehicle makes and models offered on the vehicle form (KAN-239), kept by the service admin; retired (active false), never deleted. The vehicle keeps the text it was saved with.';
-- enable row-level security for "vs_vehicle_models" table
ALTER TABLE "vs_vehicle_models" ENABLE ROW LEVEL SECURITY;
