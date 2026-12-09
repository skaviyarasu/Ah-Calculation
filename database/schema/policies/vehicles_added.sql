-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_vehicles.sql

-- create policy "Vehicles added"
CREATE POLICY "Vehicles added" ON "vs_vehicles" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (vehicle_service_can('manage_job_cards'::text));
