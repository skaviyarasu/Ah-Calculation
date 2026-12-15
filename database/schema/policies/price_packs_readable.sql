-- atlas:import ../functions/sp_can.sql
-- atlas:import ../tables/sp_packs.sql

-- create policy "Price packs readable"
CREATE POLICY "Price packs readable" ON "sp_packs" AS PERMISSIVE FOR SELECT TO PUBLIC USING (sp_can('use_price_calculator'::text) OR sp_can('manage_prices'::text));
