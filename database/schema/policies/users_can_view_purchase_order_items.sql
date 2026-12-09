-- atlas:import ../tables/purchase_order_items.sql

-- create policy "Users can view purchase order items"
CREATE POLICY "Users can view purchase order items" ON "purchase_order_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
