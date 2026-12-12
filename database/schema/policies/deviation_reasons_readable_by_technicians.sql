-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_deviation_reasons.sql

-- create policy "Deviation reasons readable by technicians"
CREATE POLICY "Deviation reasons readable by technicians" ON "vs_deviation_reasons" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text));
