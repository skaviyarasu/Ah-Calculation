-- atlas:import ../tables/purchase_order_items.sql

-- create policy "Authenticated users can manage purchase order items"
CREATE POLICY "Authenticated users can manage purchase order items" ON "purchase_order_items" AS PERMISSIVE FOR ALL TO PUBLIC USING (auth.role() = 'authenticated'::text);
