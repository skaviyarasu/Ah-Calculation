-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_andon_calls.sql

-- create policy "Andon calls readable"
CREATE POLICY "Andon calls readable" ON "vs_andon_calls" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
