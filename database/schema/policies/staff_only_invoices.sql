-- atlas:import ../functions/is_staff.sql
-- atlas:import ../tables/invoices.sql

-- create policy "Staff only"
CREATE POLICY "Staff only" ON "invoices" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
