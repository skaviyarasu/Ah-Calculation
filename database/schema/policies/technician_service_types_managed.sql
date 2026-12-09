-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_technician_service_types.sql

-- create policy "Technician service types managed"
CREATE POLICY "Technician service types managed" ON "vs_technician_service_types" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));
