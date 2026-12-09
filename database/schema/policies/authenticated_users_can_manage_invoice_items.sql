-- atlas:import ../tables/invoice_items.sql

-- create policy "Authenticated users can manage invoice items"
CREATE POLICY "Authenticated users can manage invoice items" ON "invoice_items" AS PERMISSIVE FOR ALL TO PUBLIC USING (auth.role() = 'authenticated'::text);
