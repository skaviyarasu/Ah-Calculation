-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_quality_checks.sql

-- create policy "Quality checks readable"
CREATE POLICY "Quality checks readable" ON "vs_job_card_quality_checks" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
