-- atlas:import ../functions/sm_can.sql
-- atlas:import ../tables/sm_block_lines.sql

-- create policy "Supermarket block lines readable"
CREATE POLICY "Supermarket block lines readable" ON "sm_block_lines" AS PERMISSIVE FOR SELECT TO PUBLIC USING (EXISTS (SELECT 1 FROM sm_blocks b WHERE (b.id = sm_block_lines.block_id)));
