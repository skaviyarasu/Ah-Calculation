-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_waiting_reasons.sql

-- create policy "Waiting reasons readable"
CREATE POLICY "Waiting reasons readable" ON "vs_waiting_reasons" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
