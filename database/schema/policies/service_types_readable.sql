-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_service_types.sql

-- create policy "Service types readable"
CREATE POLICY "Service types readable" ON "vs_service_types" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
