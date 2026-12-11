-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_non_productive_reasons.sql

-- create policy "Non-productive reasons readable"
CREATE POLICY "Non-productive reasons readable" ON "vs_non_productive_reasons" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
