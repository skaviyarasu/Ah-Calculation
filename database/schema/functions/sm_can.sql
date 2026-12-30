-- atlas:import sp_can.sql
-- atlas:import mf_can.sql

-- create "sm_can" function
CREATE FUNCTION "sm_can" ("p_what" text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT CASE p_what
  WHEN 'view' THEN sp_can('use_price_calculator') OR mf_can('view_production')
  WHEN 'block' THEN sp_can('use_price_calculator')
  WHEN 'lead' THEN sp_can('admin_sales')
  WHEN 'pack' THEN mf_can('record_production') OR mf_can('manage_work_orders')
  WHEN 'manage' THEN mf_can('manage_work_orders')
  ELSE false END;
$$;
-- set comment to function: "sm_can"
COMMENT ON FUNCTION "sm_can" IS 'Supermarket rights from the existing ones: view (sales and production), block (sales), lead (sales admin: every block, extend), pack (production team or planner), manage (production planner or admin: load, correct, dispatch).';
