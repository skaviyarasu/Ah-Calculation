-- atlas:import ../tables/user_branch_map.sql

-- create policy "Users view own branch map"
CREATE POLICY "Users view own branch map" ON "user_branch_map" AS PERMISSIVE FOR SELECT TO PUBLIC USING (auth.uid() = user_id);
