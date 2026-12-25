-- atlas:import ../functions/sp_can.sql
-- atlas:import ../tables/sp_warranty_rates.sql

-- create policy "Warranty rates managed"
CREATE POLICY "Warranty rates managed" ON "sp_warranty_rates" AS PERMISSIVE FOR ALL TO PUBLIC USING (sp_can('manage_prices'::text)) WITH CHECK (sp_can('manage_prices'::text));
