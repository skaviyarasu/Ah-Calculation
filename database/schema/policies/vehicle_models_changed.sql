-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_vehicle_models.sql

-- create policy "Vehicle models changed"
CREATE POLICY "Vehicle models changed" ON "vs_vehicle_models" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));
