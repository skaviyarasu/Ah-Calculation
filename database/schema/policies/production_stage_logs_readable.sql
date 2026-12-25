-- atlas:import ../functions/mf_can.sql
-- atlas:import ../tables/mf_stage_logs.sql

-- create policy "Production stage logs readable"
CREATE POLICY "Production stage logs readable" ON "mf_stage_logs" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mf_can('record_production'::text));
