-- atlas:import ../functions/is_staff.sql
-- atlas:import ../tables/inventory_stock_levels.sql

-- create policy "Staff only"
CREATE POLICY "Staff only" ON "inventory_stock_levels" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
