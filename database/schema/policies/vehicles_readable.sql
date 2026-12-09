-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_vehicles.sql

-- create policy "Vehicles readable"
CREATE POLICY "Vehicles readable" ON "vs_vehicles" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
