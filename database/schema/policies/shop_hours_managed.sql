-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_shop_hours.sql

-- create policy "Shop hours managed"
CREATE POLICY "Shop hours managed" ON "vs_shop_hours" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));
