-- atlas:import ../tables/inventory_transactions.sql

-- create policy "Users can view inventory transactions"
CREATE POLICY "Users can view inventory transactions" ON "inventory_transactions" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
