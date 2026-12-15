-- atlas:import ../functions/sp_can.sql
-- atlas:import ../tables/sp_dealers.sql

-- create policy "Dealers managed"
CREATE POLICY "Dealers managed" ON "sp_dealers" AS PERMISSIVE FOR ALL TO PUBLIC USING (sp_can('manage_prices'::text)) WITH CHECK (sp_can('manage_prices'::text));
