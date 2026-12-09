-- atlas:import ../tables/inventory_cost_layers.sql

-- create policy "System can manage cost layers"
CREATE POLICY "System can manage cost layers" ON "inventory_cost_layers" AS PERMISSIVE FOR ALL TO PUBLIC USING (auth.role() = 'authenticated'::text);
