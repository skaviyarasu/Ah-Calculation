-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_units.sql

-- create policy "Units edited"
CREATE POLICY "Units edited" ON "vs_units" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (vehicle_service_can('manage_job_cards'::text)) WITH CHECK (vehicle_service_can('manage_job_cards'::text));
