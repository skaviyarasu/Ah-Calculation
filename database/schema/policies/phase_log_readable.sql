-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_phase_log.sql

-- create policy "Phase log readable"
CREATE POLICY "Phase log readable" ON "vs_job_card_phase_log" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
