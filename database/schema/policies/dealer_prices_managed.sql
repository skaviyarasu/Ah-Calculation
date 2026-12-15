-- atlas:import ../functions/sp_can.sql
-- atlas:import ../tables/sp_dealer_prices.sql

-- create policy "Dealer prices managed"
CREATE POLICY "Dealer prices managed" ON "sp_dealer_prices" AS PERMISSIVE FOR ALL TO PUBLIC USING (sp_can('manage_prices'::text)) WITH CHECK (sp_can('manage_prices'::text));
