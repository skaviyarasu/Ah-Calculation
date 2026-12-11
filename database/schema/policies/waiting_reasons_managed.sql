-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_waiting_reasons.sql

-- create policy "Waiting reasons managed"
CREATE POLICY "Waiting reasons managed" ON "vs_waiting_reasons" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));
