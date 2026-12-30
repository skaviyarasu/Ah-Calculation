-- atlas:import ../functions/sm_can.sql
-- atlas:import ../tables/sm_blocks.sql

-- create policy "Supermarket blocks readable"
CREATE POLICY "Supermarket blocks readable" ON "sm_blocks" AS PERMISSIVE FOR SELECT TO PUBLIC USING (((blocked_by = auth.uid()) AND sm_can('block'::text)) OR sm_can('lead'::text) OR mf_can('view_production'::text));
