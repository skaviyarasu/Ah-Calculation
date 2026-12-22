-- atlas:import current_user_has_any_permission.sql
-- atlas:import is_current_user_admin.sql

-- create "vehicle_service_can" function
CREATE FUNCTION "vehicle_service_can" ("p_permission" text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT is_current_user_admin() OR current_user_has_any_permission(p_permission, 'vehicle_service') OR (p_permission = 'view_job_cards' AND current_user_has_any_permission('admin_service', 'vehicle_service')); $$;
