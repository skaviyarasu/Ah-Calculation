-- atlas:import ../tables/inv_purchase_orders.sql

-- create policy "Authenticated users can manage purchase orders"
CREATE POLICY "Authenticated users can manage purchase orders" ON "inv_purchase_orders" AS PERMISSIVE FOR ALL TO PUBLIC USING (auth.role() = 'authenticated'::text);
