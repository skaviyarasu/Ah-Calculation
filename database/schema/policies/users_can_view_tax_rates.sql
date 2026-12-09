-- atlas:import ../tables/tax_rates.sql

-- create policy "Users can view tax rates"
CREATE POLICY "Users can view tax rates" ON "tax_rates" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
