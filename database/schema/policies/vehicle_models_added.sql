-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_vehicle_models.sql

-- create policy "Vehicle models added"
CREATE POLICY "Vehicle models added" ON "vs_vehicle_models" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (vehicle_service_can('manage_service_setup'::text));
