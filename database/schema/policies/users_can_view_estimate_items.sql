-- atlas:import ../tables/estimate_items.sql

-- create policy "Users can view estimate items"
CREATE POLICY "Users can view estimate items" ON "estimate_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
