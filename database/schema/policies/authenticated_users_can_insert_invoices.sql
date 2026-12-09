-- atlas:import ../tables/invoices.sql

-- create policy "Authenticated users can insert invoices"
CREATE POLICY "Authenticated users can insert invoices" ON "invoices" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (auth.role() = 'authenticated'::text);
