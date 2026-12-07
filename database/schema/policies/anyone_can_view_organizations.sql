-- atlas:import ../tables/organizations.sql

-- create policy "Anyone can view organizations"
CREATE POLICY "Anyone can view organizations" ON "organizations" AS PERMISSIVE FOR SELECT TO PUBLIC USING (auth.uid() IS NOT NULL);
