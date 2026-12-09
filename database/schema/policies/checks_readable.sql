-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_checks.sql

-- create policy "Checks readable"
CREATE POLICY "Checks readable" ON "vs_job_card_checks" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
