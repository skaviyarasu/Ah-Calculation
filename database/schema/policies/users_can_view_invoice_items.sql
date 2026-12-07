-- atlas:import ../tables/invoice_items.sql

-- create policy "Users can view invoice items"
CREATE POLICY "Users can view invoice items" ON "invoice_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
