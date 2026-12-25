-- atlas:import ../functions/mf_can.sql
-- atlas:import ../tables/sp_packs.sql

-- create policy "Price packs readable by production"
CREATE POLICY "Price packs readable by production" ON "sp_packs" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mf_can('record_production'::text));
