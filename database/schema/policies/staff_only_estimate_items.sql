-- atlas:import ../functions/is_staff.sql
-- atlas:import ../tables/estimate_items.sql

-- create policy "Staff only"
CREATE POLICY "Staff only" ON "estimate_items" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
