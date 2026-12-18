-- atlas:import ../functions/cell_grouping_is_admin.sql
-- atlas:import ../tables/cell_grouping_devices.sql

-- create policy "Devices read by admins"
CREATE POLICY "Devices read by admins" ON "cell_grouping_devices" AS PERMISSIVE FOR SELECT TO PUBLIC USING (cell_grouping_is_admin());
