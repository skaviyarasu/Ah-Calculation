-- atlas:import ../tables/inv_purchase_orders.sql

-- create policy "POs are visible"
CREATE POLICY "POs are visible" ON "inv_purchase_orders" AS PERMISSIVE FOR SELECT TO PUBLIC USING (auth.uid() IS NOT NULL);
