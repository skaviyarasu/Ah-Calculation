-- atlas:import ../functions/sp_can.sql
-- atlas:import ../tables/sp_stage_chances.sql

-- create policy "Stage chances managed"
CREATE POLICY "Stage chances managed" ON "sp_stage_chances" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (sp_can('manage_prices'::text)) WITH CHECK (sp_can('manage_prices'::text));
