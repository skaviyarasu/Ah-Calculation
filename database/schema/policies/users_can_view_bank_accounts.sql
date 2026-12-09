-- atlas:import ../tables/bank_accounts.sql

-- create policy "Users can view bank accounts"
CREATE POLICY "Users can view bank accounts" ON "bank_accounts" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
