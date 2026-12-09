-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_stage_logs.sql

-- create policy "Stage logs readable"
CREATE POLICY "Stage logs readable" ON "vs_job_card_stage_logs" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
