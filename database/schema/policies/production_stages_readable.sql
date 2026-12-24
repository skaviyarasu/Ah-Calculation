-- atlas:import ../functions/mf_can.sql
-- atlas:import ../tables/mf_stages.sql

-- create policy "Production stages readable"
CREATE POLICY "Production stages readable" ON "mf_stages" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mf_can('record_production'::text));
