-- atlas:import ../functions/sm_can.sql
-- atlas:import ../tables/sm_units.sql

-- create policy "Supermarket units readable"
CREATE POLICY "Supermarket units readable" ON "sm_units" AS PERMISSIVE FOR SELECT TO PUBLIC USING (sm_can('lead'::text) OR mf_can('view_production'::text) OR (EXISTS (SELECT 1 FROM sm_blocks b WHERE (b.id = sm_units.block_id))));
