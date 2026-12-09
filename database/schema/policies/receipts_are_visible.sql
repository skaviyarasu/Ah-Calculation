-- atlas:import ../tables/goods_receipts.sql

-- create policy "Receipts are visible"
CREATE POLICY "Receipts are visible" ON "goods_receipts" AS PERMISSIVE FOR SELECT TO PUBLIC USING (auth.uid() IS NOT NULL);
