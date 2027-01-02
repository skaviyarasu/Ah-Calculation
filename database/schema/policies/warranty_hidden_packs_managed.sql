-- atlas:import ../functions/sp_can.sql
-- atlas:import ../tables/sp_warranty_hidden_packs.sql

-- create policy "Warranty hidden packs managed"
CREATE POLICY "Warranty hidden packs managed" ON "sp_warranty_hidden_packs" AS PERMISSIVE FOR ALL TO PUBLIC USING (sp_can('manage_prices'::text)) WITH CHECK (sp_can('manage_prices'::text));
