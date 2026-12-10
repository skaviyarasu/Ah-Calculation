-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_shop_holidays.sql

-- create policy "Shop holidays readable"
CREATE POLICY "Shop holidays readable" ON "vs_shop_holidays" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
