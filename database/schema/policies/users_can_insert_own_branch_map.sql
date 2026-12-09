-- atlas:import ../tables/user_branch_map.sql

-- create policy "Users can insert own branch map"
CREATE POLICY "Users can insert own branch map" ON "user_branch_map" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (auth.uid() = user_id);
