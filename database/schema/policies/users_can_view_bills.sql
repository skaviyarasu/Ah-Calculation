-- atlas:import ../tables/bills.sql

-- create policy "Users can view bills"
CREATE POLICY "Users can view bills" ON "bills" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
