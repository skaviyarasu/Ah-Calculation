-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/job_card_problems.sql
-- atlas:import ../tables/job_cards.sql

-- create policy "Problems readable"
CREATE POLICY "Problems readable" ON "job_card_problems" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
