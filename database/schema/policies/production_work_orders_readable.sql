-- atlas:import ../functions/mf_can.sql
-- atlas:import ../tables/mf_work_orders.sql

-- create policy "Production work orders readable"
CREATE POLICY "Production work orders readable" ON "mf_work_orders" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mf_can('record_production'::text));
