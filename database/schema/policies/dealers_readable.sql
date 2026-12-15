-- atlas:import ../functions/sp_can.sql
-- atlas:import ../tables/sp_dealers.sql

-- create policy "Dealers readable"
CREATE POLICY "Dealers readable" ON "sp_dealers" AS PERMISSIVE FOR SELECT TO PUBLIC USING (sp_can('use_price_calculator'::text) OR sp_can('manage_prices'::text));
