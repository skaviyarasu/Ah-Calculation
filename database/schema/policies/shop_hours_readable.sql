-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_shop_hours.sql

-- create policy "Shop hours readable"
CREATE POLICY "Shop hours readable" ON "vs_shop_hours" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
