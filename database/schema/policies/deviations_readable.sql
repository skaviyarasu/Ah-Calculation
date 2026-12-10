-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_deviations.sql

-- create policy "Deviations readable"
CREATE POLICY "Deviations readable" ON "vs_job_card_deviations" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
