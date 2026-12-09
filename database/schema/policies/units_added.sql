-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_units.sql

-- create policy "Units added"
CREATE POLICY "Units added" ON "vs_units" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (vehicle_service_can('manage_job_cards'::text));
