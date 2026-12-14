-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../functions/vs_job_card_is_mine.sql
-- atlas:import ../tables/vs_signatures.sql

-- create policy "Signatures of own job cards readable"
CREATE POLICY "Signatures of own job cards readable" ON "vs_signatures" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text) AND vs_job_card_is_mine(job_card_id));
