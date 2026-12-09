-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../functions/vs_job_card_status.sql
-- atlas:import ../tables/vs_job_card_stage_logs.sql

-- create policy "Stage logs edited while open"
CREATE POLICY "Stage logs edited while open" ON "vs_job_card_stage_logs" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_job_cards'::text) AND (vs_job_card_status(job_card_id) = 'open'::text)) WITH CHECK (vehicle_service_can('manage_job_cards'::text) AND (vs_job_card_status(job_card_id) = 'open'::text));
