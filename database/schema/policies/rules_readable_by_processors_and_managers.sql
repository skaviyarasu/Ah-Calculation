-- atlas:import ../functions/cell_grouping_is_admin.sql
-- atlas:import ../tables/cell_grouping_rules.sql

-- create policy "Rules readable by processors and managers"
CREATE POLICY "Rules readable by processors and managers" ON "cell_grouping_rules" AS PERMISSIVE FOR SELECT TO PUBLIC USING (cell_grouping_is_admin());
