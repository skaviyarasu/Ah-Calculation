-- atlas:import current_user_has_any_permission.sql
-- atlas:import is_current_user_admin.sql

-- create "cell_grouping_is_admin" function
CREATE FUNCTION "cell_grouping_is_admin" () RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT is_current_user_admin() OR current_user_has_any_permission('admin_cell_grading', 'cell_grouping'); $$;
-- set comment to function: "cell_grouping_is_admin"
COMMENT ON FUNCTION "cell_grouping_is_admin" IS 'KAN-167: Administrator, or a role with admin_cell_grading (cell_grouping): grading history, NA page, devices and office network.';
