-- atlas:import ../tables/inventory_transactions.sql

-- create policy "Authenticated users can insert inventory transactions"
CREATE POLICY "Authenticated users can insert inventory transactions" ON "inventory_transactions" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (true);
