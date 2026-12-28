-- atlas:import is_current_user_admin.sql
-- atlas:import current_user_has_any_permission.sql

-- create "mf_can" function
CREATE FUNCTION "mf_can" ("p_permission" text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT is_current_user_admin() OR current_user_has_any_permission(p_permission, 'production') OR (p_permission IN ('record_production', 'manage_work_orders', 'view_production') AND current_user_has_any_permission('admin_production', 'production')) OR (p_permission = 'view_production' AND (current_user_has_any_permission('record_production', 'production') OR current_user_has_any_permission('manage_work_orders', 'production'))); $$;
-- set comment to function: "mf_can"
COMMENT ON FUNCTION "mf_can" IS 'KAN-231, KAN-255: Administrator, or a role with the permission on resource production. admin_production also counts as record_production and manage_work_orders; view_production (read the production pages) = record_production, manage_work_orders or admin_production.';
