-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../functions/vs_job_card_status.sql
-- atlas:import ../tables/vs_job_card_labour.sql

-- create policy "Labour edited while completed"
CREATE POLICY "Labour edited while completed" ON "vs_job_card_labour" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('record_job_charges'::text) AND (vs_job_card_status(job_card_id) = 'completed'::text)) WITH CHECK (vehicle_service_can('record_job_charges'::text) AND (vs_job_card_status(job_card_id) = 'completed'::text));
