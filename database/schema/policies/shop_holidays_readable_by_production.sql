-- atlas:import ../functions/mf_can.sql
-- atlas:import ../tables/vs_shop_holidays.sql

-- create policy "Shop holidays readable by production"
CREATE POLICY "Shop holidays readable by production" ON "vs_shop_holidays" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mf_can('record_production'::text));
