-- atlas:import ../functions/sp_can.sql
-- atlas:import ../tables/sp_rate_history.sql

-- create policy "Rate history readable"
CREATE POLICY "Rate history readable" ON "sp_rate_history" AS PERMISSIVE FOR SELECT TO PUBLIC USING (sp_can('manage_prices'::text));
