-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/service_technicians.sql

-- create policy "Technicians managed"
CREATE POLICY "Technicians managed" ON "service_technicians" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));
