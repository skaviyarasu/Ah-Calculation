-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_shop_hours.sql

-- create policy "Shop hours readable by technicians"
CREATE POLICY "Shop hours readable by technicians" ON "vs_shop_hours" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text));
