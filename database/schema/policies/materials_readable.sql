-- atlas:import ../functions/mf_can.sql
-- atlas:import ../tables/mt_materials.sql

-- create policy "Materials readable"
CREATE POLICY "Materials readable" ON "mt_materials" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mf_can('view_production'::text));
