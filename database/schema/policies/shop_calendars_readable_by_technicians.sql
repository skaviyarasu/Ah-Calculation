-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_shop_calendars.sql

-- create policy "Shop calendars readable by technicians"
CREATE POLICY "Shop calendars readable by technicians" ON "vs_shop_calendars" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text));
