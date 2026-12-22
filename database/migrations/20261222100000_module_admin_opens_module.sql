-- KAN-217: a module's admin right also opens that module.
-- KAN-167 added admin_service and admin_sales, but on their own they opened nothing: the service screens need
-- view_job_cards and the sales screens use_price_calculator. Now:
--   admin_service (vehicle_service) also counts as view_job_cards
--   admin_sales   (sales)           also counts as use_price_calculator
-- Cell grading needs no change: cell_grouping_access_problem already lets cell_grouping_is_admin() in.
-- Only the two helpers change; every policy and function that calls them picks this up. Privileges unchanged.
-- Modify "vehicle_service_can" function
CREATE OR REPLACE FUNCTION "vehicle_service_can" ("p_permission" text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT is_current_user_admin() OR current_user_has_any_permission(p_permission, 'vehicle_service') OR (p_permission = 'view_job_cards' AND current_user_has_any_permission('admin_service', 'vehicle_service')); $$;
-- Modify "sp_can" function
CREATE OR REPLACE FUNCTION "sp_can" ("p_permission" text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT is_current_user_admin() OR current_user_has_any_permission(p_permission, 'sales') OR (p_permission = 'use_price_calculator' AND current_user_has_any_permission('admin_sales', 'sales')); $$;
