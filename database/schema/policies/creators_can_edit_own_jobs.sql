-- atlas:import ../functions/current_user_has_role.sql
-- atlas:import ../tables/battery_optimization_jobs.sql

-- create policy "Creators can edit own jobs"
CREATE POLICY "Creators can edit own jobs" ON "battery_optimization_jobs" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((auth.uid() = user_id) AND (current_user_has_role('creator'::text) OR current_user_has_role('admin'::text)) AND (current_user_has_role('admin'::text) OR (status = ANY (ARRAY['draft'::text, 'needs_modification'::text]))));
