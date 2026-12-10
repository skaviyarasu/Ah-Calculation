-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_shop_calendars.sql

-- create policy "Shop calendars readable"
CREATE POLICY "Shop calendars readable" ON "vs_shop_calendars" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
