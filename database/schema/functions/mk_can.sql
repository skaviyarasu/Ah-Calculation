-- atlas:import is_current_user_admin.sql
-- atlas:import current_user_has_any_permission.sql

-- create "mk_can" function
CREATE FUNCTION "mk_can" ("p_permission" text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT is_current_user_admin() OR current_user_has_any_permission(p_permission, 'marketing') OR (p_permission = 'record_expo_leads' AND current_user_has_any_permission('admin_marketing', 'marketing')); $$;
-- set comment to function: "mk_can"
COMMENT ON FUNCTION "mk_can" IS 'KAN-226: Administrator, or a role with the permission on resource marketing; admin_marketing also counts as record_expo_leads.';
