-- atlas:import ../functions/sp_can.sql
-- atlas:import ../tables/sp_warranty_hidden_packs.sql

-- create policy "Warranty hidden packs readable"
CREATE POLICY "Warranty hidden packs readable" ON "sp_warranty_hidden_packs" AS PERMISSIVE FOR SELECT TO PUBLIC USING (sp_can('use_price_calculator'::text) OR sp_can('manage_prices'::text));
