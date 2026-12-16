-- atlas:import ../functions/is_current_user_admin.sql
-- atlas:import ../tables/sp_activities.sql

-- create policy "Own sales activities readable"
CREATE POLICY "Own sales activities readable" ON "sp_activities" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((owner_id = auth.uid()) OR is_current_user_admin());
