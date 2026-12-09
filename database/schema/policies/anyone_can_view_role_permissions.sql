-- atlas:import ../tables/role_permissions.sql

-- create policy "Anyone can view role permissions"
CREATE POLICY "Anyone can view role permissions" ON "role_permissions" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
