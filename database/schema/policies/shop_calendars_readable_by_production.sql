-- atlas:import ../functions/mf_can.sql
-- atlas:import ../tables/vs_shop_calendars.sql

-- create policy "Shop calendars readable by production"
CREATE POLICY "Shop calendars readable by production" ON "vs_shop_calendars" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mf_can('record_production'::text));
