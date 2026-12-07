-- atlas:import ../tables/inventory_cost_layers.sql

-- create policy "Users can view cost layers"
CREATE POLICY "Users can view cost layers" ON "inventory_cost_layers" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
