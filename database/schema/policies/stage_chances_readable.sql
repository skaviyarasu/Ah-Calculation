-- atlas:import ../functions/sp_can.sql
-- atlas:import ../tables/sp_stage_chances.sql

-- create policy "Stage chances readable"
CREATE POLICY "Stage chances readable" ON "sp_stage_chances" AS PERMISSIVE FOR SELECT TO PUBLIC USING (sp_can('use_price_calculator'::text) OR sp_can('manage_prices'::text));
