-- atlas:import ../functions/sp_can.sql
-- atlas:import ../tables/sp_warranties.sql

-- create policy "Warranties changed"
CREATE POLICY "Warranties changed" ON "sp_warranties" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (sp_can('manage_prices'::text)) WITH CHECK (sp_can('manage_prices'::text));
