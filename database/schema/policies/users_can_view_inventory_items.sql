-- atlas:import ../tables/inventory_items.sql

-- create policy "Users can view inventory items"
CREATE POLICY "Users can view inventory items" ON "inventory_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
