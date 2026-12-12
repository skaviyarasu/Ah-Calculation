-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../functions/vs_my_technician_id.sql
-- atlas:import ../tables/vs_job_card_stage_logs.sql

-- create policy "Own stage logs readable"
CREATE POLICY "Own stage logs readable" ON "vs_job_card_stage_logs" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text) AND (technician_id = vs_my_technician_id()));
