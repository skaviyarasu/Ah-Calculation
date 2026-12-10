-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_deviation_reasons.sql

-- create policy "Deviation reasons managed"
CREATE POLICY "Deviation reasons managed" ON "vs_deviation_reasons" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));
