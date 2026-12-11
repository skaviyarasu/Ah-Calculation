-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_vendors.sql

-- create policy "Vendors managed"
CREATE POLICY "Vendors managed" ON "vs_vendors" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));
