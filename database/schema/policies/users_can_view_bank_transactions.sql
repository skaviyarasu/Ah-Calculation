-- atlas:import ../tables/bank_transactions.sql

-- create policy "Users can view bank transactions"
CREATE POLICY "Users can view bank transactions" ON "bank_transactions" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
