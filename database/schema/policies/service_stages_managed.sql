-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/service_stages.sql

-- create policy "Service stages managed"
CREATE POLICY "Service stages managed" ON "service_stages" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));
