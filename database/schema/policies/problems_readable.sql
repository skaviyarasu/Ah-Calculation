-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_problems.sql

-- create policy "Problems readable"
CREATE POLICY "Problems readable" ON "vs_job_card_problems" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
