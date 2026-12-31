-- atlas:import ../functions/mf_can.sql
-- atlas:import ../tables/mt_bill_of_material_lines.sql

-- create policy "Battery recipes readable"
CREATE POLICY "Battery recipes readable" ON "mt_bill_of_material_lines" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mf_can('view_production'::text));
