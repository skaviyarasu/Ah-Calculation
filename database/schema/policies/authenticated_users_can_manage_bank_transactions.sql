-- atlas:import ../tables/bank_transactions.sql

-- create policy "Authenticated users can manage bank transactions"
CREATE POLICY "Authenticated users can manage bank transactions" ON "bank_transactions" AS PERMISSIVE FOR ALL TO PUBLIC USING (auth.role() = 'authenticated'::text);
