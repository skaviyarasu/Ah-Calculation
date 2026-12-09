-- atlas:import ../tables/branches.sql

-- create policy "Anyone can view branches"
CREATE POLICY "Anyone can view branches" ON "branches" AS PERMISSIVE FOR SELECT TO PUBLIC USING (auth.uid() IS NOT NULL);
