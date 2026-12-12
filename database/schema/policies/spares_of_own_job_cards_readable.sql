-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../functions/vs_job_card_is_mine.sql
-- atlas:import ../tables/vs_job_card_spares.sql

-- create policy "Spares of own job cards readable"
CREATE POLICY "Spares of own job cards readable" ON "vs_job_card_spares" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text) AND vs_job_card_is_mine(job_card_id));
