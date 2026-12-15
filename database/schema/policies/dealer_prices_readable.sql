-- atlas:import ../functions/sp_can.sql
-- atlas:import ../tables/sp_dealer_prices.sql

-- create policy "Dealer prices readable"
CREATE POLICY "Dealer prices readable" ON "sp_dealer_prices" AS PERMISSIVE FOR SELECT TO PUBLIC USING (sp_can('use_price_calculator'::text) OR sp_can('manage_prices'::text));
