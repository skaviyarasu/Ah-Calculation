-- atlas:import ../functions/sp_can.sql
-- atlas:import ../tables/sp_warranty_rates.sql

-- create policy "Warranty rates readable"
CREATE POLICY "Warranty rates readable" ON "sp_warranty_rates" AS PERMISSIVE FOR SELECT TO PUBLIC USING (sp_can('use_price_calculator'::text) OR sp_can('manage_prices'::text));
