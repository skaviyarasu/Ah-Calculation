-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_non_productive_reasons.sql

-- create policy "Non-productive reasons managed"
CREATE POLICY "Non-productive reasons managed" ON "vs_non_productive_reasons" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));
