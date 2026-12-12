-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_shop_holidays.sql

-- create policy "Shop holidays readable by technicians"
CREATE POLICY "Shop holidays readable by technicians" ON "vs_shop_holidays" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text));
