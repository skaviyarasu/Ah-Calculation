-- atlas:import ../tables/purchase_orders.sql

-- create policy "POs are visible"
CREATE POLICY "POs are visible" ON "purchase_orders" AS PERMISSIVE FOR SELECT TO PUBLIC USING (auth.uid() IS NOT NULL);
