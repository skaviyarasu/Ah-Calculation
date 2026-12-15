-- atlas:import ../functions/sp_can.sql
-- atlas:import ../tables/sp_rates.sql

-- create policy "Price rates readable"
CREATE POLICY "Price rates readable" ON "sp_rates" AS PERMISSIVE FOR SELECT TO PUBLIC USING (sp_can('use_price_calculator'::text) OR sp_can('manage_prices'::text));
