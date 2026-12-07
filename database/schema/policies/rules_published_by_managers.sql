-- atlas:import ../functions/current_user_has_any_permission.sql
-- atlas:import ../functions/is_current_user_admin.sql
-- atlas:import ../tables/cell_grouping_rules.sql

-- create policy "Rules published by managers"
CREATE POLICY "Rules published by managers" ON "cell_grouping_rules" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((is_current_user_admin() OR current_user_has_any_permission('manage_grouping_rules'::text, 'cell_grouping'::text)) AND (uploaded_by = auth.uid()));
