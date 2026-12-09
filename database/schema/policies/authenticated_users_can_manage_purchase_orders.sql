-- atlas:import ../tables/purchase_orders.sql

-- create policy "Authenticated users can manage purchase orders"
CREATE POLICY "Authenticated users can manage purchase orders" ON "purchase_orders" AS PERMISSIVE FOR ALL TO PUBLIC USING (auth.role() = 'authenticated'::text);
