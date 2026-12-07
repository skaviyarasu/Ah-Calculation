-- atlas:import ../tables/sales_transactions.sql

-- create policy "Users can view sales transactions"
CREATE POLICY "Users can view sales transactions" ON "sales_transactions" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
