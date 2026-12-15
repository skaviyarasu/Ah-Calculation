-- atlas:import ../functions/sp_can.sql
-- atlas:import ../tables/sp_rates.sql

-- create policy "Price rates managed"
CREATE POLICY "Price rates managed" ON "sp_rates" AS PERMISSIVE FOR ALL TO PUBLIC USING (sp_can('manage_prices'::text)) WITH CHECK (sp_can('manage_prices'::text));
