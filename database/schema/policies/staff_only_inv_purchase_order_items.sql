-- atlas:import ../functions/is_staff.sql
-- atlas:import ../tables/inv_purchase_order_items.sql

-- create policy "Staff only"
CREATE POLICY "Staff only" ON "inv_purchase_order_items" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
