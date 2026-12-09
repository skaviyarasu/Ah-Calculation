-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../functions/vs_job_card_status.sql
-- atlas:import ../tables/vs_job_card_problems.sql

-- create policy "Problems edited while open"
CREATE POLICY "Problems edited while open" ON "vs_job_card_problems" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_job_cards'::text) AND (vs_job_card_status(job_card_id) = 'open'::text)) WITH CHECK (vehicle_service_can('manage_job_cards'::text) AND (vs_job_card_status(job_card_id) = 'open'::text));
