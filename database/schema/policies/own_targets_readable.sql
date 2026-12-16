-- atlas:import ../functions/is_current_user_admin.sql
-- atlas:import ../tables/sp_targets.sql

-- create policy "Own targets readable"
CREATE POLICY "Own targets readable" ON "sp_targets" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((owner_id = auth.uid()) OR is_current_user_admin());
