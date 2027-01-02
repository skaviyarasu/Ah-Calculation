-- atlas:import ../functions/is_staff.sql
-- atlas:import ../tables/bank_transactions.sql

-- create policy "Staff only"
CREATE POLICY "Staff only" ON "bank_transactions" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
