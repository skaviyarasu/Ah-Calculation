-- atlas:import ../tables/invoice_payments.sql

-- create policy "Authenticated users can manage invoice payments"
CREATE POLICY "Authenticated users can manage invoice payments" ON "invoice_payments" AS PERMISSIVE FOR ALL TO PUBLIC USING (auth.role() = 'authenticated'::text);
