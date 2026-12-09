-- atlas:import ../tables/user_roles.sql

-- create policy "Users can view own role"
CREATE POLICY "Users can view own role" ON "user_roles" AS PERMISSIVE FOR SELECT TO PUBLIC USING (auth.uid() = user_id);
