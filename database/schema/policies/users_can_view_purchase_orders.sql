-- atlas:import ../tables/purchase_orders.sql

-- create policy "Users can view purchase orders"
CREATE POLICY "Users can view purchase orders" ON "purchase_orders" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
