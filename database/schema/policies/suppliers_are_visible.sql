-- atlas:import ../tables/inventory_suppliers.sql

-- create policy "Suppliers are visible"
CREATE POLICY "Suppliers are visible" ON "inventory_suppliers" AS PERMISSIVE FOR SELECT TO PUBLIC USING (auth.uid() IS NOT NULL);
