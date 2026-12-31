-- atlas:import ../functions/mf_can.sql
-- atlas:import ../tables/mt_pack_materials.sql

-- create policy "Pack materials readable"
CREATE POLICY "Pack materials readable" ON "mt_pack_materials" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mf_can('view_production'::text));
