-- atlas:import ../functions/mf_can.sql
-- atlas:import ../tables/vs_shop_hours.sql

-- create policy "Shop hours readable by production"
CREATE POLICY "Shop hours readable by production" ON "vs_shop_hours" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mf_can('record_production'::text));
