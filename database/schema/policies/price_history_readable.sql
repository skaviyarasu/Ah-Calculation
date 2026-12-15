-- atlas:import ../functions/sp_can.sql
-- atlas:import ../tables/sp_price_history.sql

-- create policy "Price history readable"
CREATE POLICY "Price history readable" ON "sp_price_history" AS PERMISSIVE FOR SELECT TO PUBLIC USING (sp_can('manage_prices'::text));
