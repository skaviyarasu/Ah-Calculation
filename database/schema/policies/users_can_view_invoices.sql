-- atlas:import ../tables/invoices.sql

-- create policy "Users can view invoices"
CREATE POLICY "Users can view invoices" ON "invoices" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
