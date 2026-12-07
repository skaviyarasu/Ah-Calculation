-- atlas:import ../tables/bills.sql

-- create policy "Authenticated users can manage bills"
CREATE POLICY "Authenticated users can manage bills" ON "bills" AS PERMISSIVE FOR ALL TO PUBLIC USING (auth.role() = 'authenticated'::text);
