-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_shop_holidays.sql

-- create policy "Shop holidays managed"
CREATE POLICY "Shop holidays managed" ON "vs_shop_holidays" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));
