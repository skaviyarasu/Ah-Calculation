-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_stages.sql

-- create policy "Service stages readable"
CREATE POLICY "Service stages readable" ON "vs_stages" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
