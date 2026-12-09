-- atlas:import ../tables/bill_payments.sql

-- create policy "Users can view bill payments"
CREATE POLICY "Users can view bill payments" ON "bill_payments" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
