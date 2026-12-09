-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_vehicles.sql

-- create policy "Vehicles edited"
CREATE POLICY "Vehicles edited" ON "vs_vehicles" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (vehicle_service_can('manage_job_cards'::text)) WITH CHECK (vehicle_service_can('manage_job_cards'::text));
