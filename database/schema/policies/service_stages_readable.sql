-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/job_cards.sql
-- atlas:import ../tables/service_stages.sql

-- create policy "Service stages readable"
CREATE POLICY "Service stages readable" ON "service_stages" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
