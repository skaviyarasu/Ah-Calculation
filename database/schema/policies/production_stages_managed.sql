-- atlas:import ../functions/mf_can.sql
-- atlas:import ../tables/mf_stages.sql

-- create policy "Production stages managed"
CREATE POLICY "Production stages managed" ON "mf_stages" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (mf_can('admin_production'::text)) WITH CHECK (mf_can('admin_production'::text));
