-- atlas:import ../functions/is_current_user_admin.sql
-- atlas:import ../tables/cell_grouping_office_ips.sql

-- create policy "Office IPs managed by admins"
CREATE POLICY "Office IPs managed by admins" ON "cell_grouping_office_ips" AS PERMISSIVE FOR ALL TO PUBLIC USING (is_current_user_admin()) WITH CHECK (is_current_user_admin());
