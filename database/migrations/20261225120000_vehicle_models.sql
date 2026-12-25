-- KAN-239: the service admin keeps the list of vehicle makes and models (Service set-up); the vehicle form picks
-- from it, with "Other" to type one not in the list yet. vs_vehicles.make_model stays the saved text.
-- Retire a model instead of deleting it.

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
-- create policy "Vehicle models readable"
CREATE POLICY "Vehicle models readable" ON "vs_vehicle_models" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
-- create policy "Vehicle models added"
CREATE POLICY "Vehicle models added" ON "vs_vehicle_models" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (vehicle_service_can('manage_service_setup'::text));
-- create policy "Vehicle models changed"
CREATE POLICY "Vehicle models changed" ON "vs_vehicle_models" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));

-- The makes and models already typed on vehicles: one per name (case and spaces ignored, the most used spelling).
INSERT INTO vs_vehicle_models (name)
SELECT DISTINCT ON (lower(btrim(make_model))) btrim(make_model)
  FROM (SELECT make_model, count(*) OVER (PARTITION BY btrim(make_model)) AS uses FROM vs_vehicles WHERE make_model IS NOT NULL AND btrim(make_model) <> '') v
 ORDER BY lower(btrim(make_model)), uses DESC, btrim(make_model);
