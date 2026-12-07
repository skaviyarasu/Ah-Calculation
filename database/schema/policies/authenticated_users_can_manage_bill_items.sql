-- atlas:import ../tables/bill_items.sql

-- create policy "Authenticated users can manage bill items"
CREATE POLICY "Authenticated users can manage bill items" ON "bill_items" AS PERMISSIVE FOR ALL TO PUBLIC USING (auth.role() = 'authenticated'::text);
