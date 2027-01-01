-- atlas:import ../functions/is_staff.sql
-- atlas:import ../tables/goods_receipt_items.sql

-- create policy "Staff only"
CREATE POLICY "Staff only" ON "goods_receipt_items" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
