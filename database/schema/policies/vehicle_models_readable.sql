-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_vehicle_models.sql

-- create policy "Vehicle models readable"
CREATE POLICY "Vehicle models readable" ON "vs_vehicle_models" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
