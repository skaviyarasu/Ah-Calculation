-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_service_types.sql

-- create policy "Service types managed"
CREATE POLICY "Service types managed" ON "vs_service_types" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));
