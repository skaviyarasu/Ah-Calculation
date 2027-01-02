-- atlas:import is_current_user_admin.sql
-- atlas:import current_user_has_any_permission.sql
-- atlas:import sm_can.sql

-- create "bi_can" function
CREATE FUNCTION "bi_can" ("p_what" text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT CASE p_what
  WHEN 'bill' THEN is_current_user_admin() OR current_user_has_any_permission('bill_dispatches', 'invoices')
  WHEN 'price' THEN sm_can('lead')
  WHEN 'view' THEN sm_can('lead') OR is_current_user_admin() OR current_user_has_any_permission('bill_dispatches', 'invoices')
  ELSE false END;
$$;
-- set comment to function: "bi_can"
COMMENT ON FUNCTION "bi_can" IS 'Billing rights: bill (accounts: fill in the Busy invoice), price (sales admin: any order), view (either). The salesperson sets the price of the own orders.';
