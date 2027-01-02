-- atlas:import ../functions/is_staff.sql
-- atlas:import ../tables/invoice_payments.sql

-- create policy "Staff only"
CREATE POLICY "Staff only" ON "invoice_payments" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
