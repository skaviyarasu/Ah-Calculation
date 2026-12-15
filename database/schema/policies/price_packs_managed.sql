-- atlas:import ../functions/sp_can.sql
-- atlas:import ../tables/sp_packs.sql

-- create policy "Price packs managed"
CREATE POLICY "Price packs managed" ON "sp_packs" AS PERMISSIVE FOR ALL TO PUBLIC USING (sp_can('manage_prices'::text)) WITH CHECK (sp_can('manage_prices'::text));
