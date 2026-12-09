-- atlas:import ../functions/current_user_has_role.sql
-- atlas:import ../tables/battery_optimization_jobs.sql

-- create policy "Verifiers can update job status"
CREATE POLICY "Verifiers can update job status" ON "battery_optimization_jobs" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((current_user_has_role('verifier'::text) OR current_user_has_role('admin'::text)) AND (status = 'pending_review'::text)) WITH CHECK ((current_user_has_role('verifier'::text) OR current_user_has_role('admin'::text)) AND (status = ANY (ARRAY['approved'::text, 'rejected'::text, 'needs_modification'::text, 'pending_review'::text])));
