-- atlas:import ../functions/sp_can.sql
-- atlas:import ../tables/sp_warranties.sql

-- create policy "Warranties readable"
CREATE POLICY "Warranties readable" ON "sp_warranties" AS PERMISSIVE FOR SELECT TO PUBLIC USING (sp_can('use_price_calculator'::text) OR sp_can('manage_prices'::text));
