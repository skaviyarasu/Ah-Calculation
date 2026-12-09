-- atlas:import ../tables/inventory_items.sql

-- create policy "Authenticated users can insert inventory items"
CREATE POLICY "Authenticated users can insert inventory items" ON "inventory_items" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (true);
