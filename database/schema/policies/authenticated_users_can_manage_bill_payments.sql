-- atlas:import ../tables/bill_payments.sql

-- create policy "Authenticated users can manage bill payments"
CREATE POLICY "Authenticated users can manage bill payments" ON "bill_payments" AS PERMISSIVE FOR ALL TO PUBLIC USING (auth.role() = 'authenticated'::text);
