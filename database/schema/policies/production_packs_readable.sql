-- atlas:import ../functions/mf_can.sql
-- atlas:import ../tables/mf_packs.sql

-- create policy "Production packs readable"
CREATE POLICY "Production packs readable" ON "mf_packs" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mf_can('record_production'::text));
