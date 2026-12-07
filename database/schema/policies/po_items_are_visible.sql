-- atlas:import ../tables/purchase_order_items.sql

-- create policy "PO items are visible"
CREATE POLICY "PO items are visible" ON "purchase_order_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING (auth.uid() IS NOT NULL);
