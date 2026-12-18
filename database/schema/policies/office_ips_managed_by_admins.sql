-- atlas:import ../functions/cell_grouping_is_admin.sql
-- atlas:import ../tables/cell_grouping_office_ips.sql

-- create policy "Office IPs managed by admins"
CREATE POLICY "Office IPs managed by admins" ON "cell_grouping_office_ips" AS PERMISSIVE FOR ALL TO PUBLIC USING (cell_grouping_is_admin()) WITH CHECK (cell_grouping_is_admin());
