-- atlas:import ../functions/sp_can.sql
-- atlas:import ../tables/sp_warranties.sql

-- create policy "Warranties added"
CREATE POLICY "Warranties added" ON "sp_warranties" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (sp_can('manage_prices'::text));
