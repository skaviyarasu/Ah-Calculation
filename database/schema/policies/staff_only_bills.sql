-- atlas:import ../functions/is_staff.sql
-- atlas:import ../tables/bills.sql

-- create policy "Staff only"
CREATE POLICY "Staff only" ON "bills" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
