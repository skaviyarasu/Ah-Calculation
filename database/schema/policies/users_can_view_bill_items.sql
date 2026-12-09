-- atlas:import ../tables/bill_items.sql

-- create policy "Users can view bill items"
CREATE POLICY "Users can view bill items" ON "bill_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
