-- atlas:import ../functions/job_card_status.sql
-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/job_card_stage_logs.sql
-- atlas:import ../tables/job_cards.sql

-- create policy "Stage logs edited while open"
CREATE POLICY "Stage logs edited while open" ON "job_card_stage_logs" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_job_cards'::text) AND (job_card_status(job_card_id) = 'open'::text)) WITH CHECK (vehicle_service_can('manage_job_cards'::text) AND (job_card_status(job_card_id) = 'open'::text));
