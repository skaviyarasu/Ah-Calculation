-- atlas:import ../tables/inventory_locations.sql

-- create policy "Locations are visible"
CREATE POLICY "Locations are visible" ON "inventory_locations" AS PERMISSIVE FOR SELECT TO PUBLIC USING (auth.uid() IS NOT NULL);
