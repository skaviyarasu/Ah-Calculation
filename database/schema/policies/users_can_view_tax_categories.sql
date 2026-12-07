-- atlas:import ../tables/tax_categories.sql

-- create policy "Users can view tax categories"
CREATE POLICY "Users can view tax categories" ON "tax_categories" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
