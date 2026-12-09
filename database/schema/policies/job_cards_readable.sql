-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create policy "Job cards readable"
CREATE POLICY "Job cards readable" ON "vs_job_cards" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
