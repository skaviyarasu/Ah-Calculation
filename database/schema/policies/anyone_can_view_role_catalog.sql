-- atlas:import ../tables/role_catalog.sql

-- create policy "Anyone can view role catalog"
CREATE POLICY "Anyone can view role catalog" ON "role_catalog" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
