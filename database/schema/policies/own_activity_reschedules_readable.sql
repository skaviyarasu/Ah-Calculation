-- atlas:import ../functions/is_current_user_admin.sql
-- atlas:import ../tables/sp_activity_reschedules.sql

-- create policy "Own activity reschedules readable"
CREATE POLICY "Own activity reschedules readable" ON "sp_activity_reschedules" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((owner_id = auth.uid()) OR is_current_user_admin());
