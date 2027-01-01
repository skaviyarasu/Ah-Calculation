-- atlas:import ../functions/is_staff.sql
-- atlas:import ../tables/tax_categories.sql

-- create policy "Staff only"
CREATE POLICY "Staff only" ON "tax_categories" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
