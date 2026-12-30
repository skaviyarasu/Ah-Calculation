-- atlas:import ../functions/mf_can.sql
-- atlas:import ../tables/mt_stock_movements.sql

-- create policy "Material moves readable"
CREATE POLICY "Material moves readable" ON "mt_stock_movements" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mf_can('view_production'::text));
