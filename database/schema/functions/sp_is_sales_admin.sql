-- atlas:import sp_can.sql

-- create "sp_is_sales_admin" function
CREATE FUNCTION "sp_is_sales_admin" () RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT sp_can('admin_sales'); $$;
-- set comment to function: "sp_is_sales_admin"
COMMENT ON FUNCTION "sp_is_sales_admin" IS 'KAN-167: Administrator, or a role with admin_sales (sales): all leads, assigning, targets, plan approval, challenges, order validation.';
