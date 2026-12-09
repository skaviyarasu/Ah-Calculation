-- atlas:import ../tables/sales_transactions.sql

-- create policy "Authenticated users can insert sales transactions"
CREATE POLICY "Authenticated users can insert sales transactions" ON "sales_transactions" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (auth.role() = 'authenticated'::text);
