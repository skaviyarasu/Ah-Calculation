-- atlas:import ../functions/mf_can.sql
-- atlas:import ../tables/mf_work_order_lines.sql

-- create policy "Production work order lines readable"
CREATE POLICY "Production work order lines readable" ON "mf_work_order_lines" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mf_can('record_production'::text));
