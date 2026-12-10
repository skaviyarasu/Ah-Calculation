-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_shop_calendars.sql

-- create policy "Shop calendars managed"
CREATE POLICY "Shop calendars managed" ON "vs_shop_calendars" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));
