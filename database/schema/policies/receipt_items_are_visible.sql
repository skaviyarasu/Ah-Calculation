-- atlas:import ../tables/goods_receipt_items.sql

-- create policy "Receipt items are visible"
CREATE POLICY "Receipt items are visible" ON "goods_receipt_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING (auth.uid() IS NOT NULL);
