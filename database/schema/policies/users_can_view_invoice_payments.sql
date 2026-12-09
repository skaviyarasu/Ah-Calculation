-- atlas:import ../tables/invoice_payments.sql

-- create policy "Users can view invoice payments"
CREATE POLICY "Users can view invoice payments" ON "invoice_payments" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
