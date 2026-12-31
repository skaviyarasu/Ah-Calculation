-- atlas:import ../functions/sm_can.sql
-- atlas:import ../tables/mf_requests.sql

-- create policy "Work order requests readable"
CREATE POLICY "Work order requests readable" ON "mf_requests" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mf_can('view_production'::text) OR sm_can('lead'::text) OR (EXISTS (SELECT 1 FROM sm_blocks b WHERE (b.id = mf_requests.block_id))));
