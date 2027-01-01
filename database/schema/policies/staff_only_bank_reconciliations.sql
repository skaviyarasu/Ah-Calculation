-- atlas:import ../functions/is_staff.sql
-- atlas:import ../tables/bank_reconciliations.sql

-- create policy "Staff only"
CREATE POLICY "Staff only" ON "bank_reconciliations" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
