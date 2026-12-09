-- atlas:import ../tables/inventory_stock_levels.sql

-- create policy "Stock levels are visible"
CREATE POLICY "Stock levels are visible" ON "inventory_stock_levels" AS PERMISSIVE FOR SELECT TO PUBLIC USING (auth.uid() IS NOT NULL);
