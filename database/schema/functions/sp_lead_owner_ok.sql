-- atlas:import sp_can.sql
-- atlas:import sp_is_sales_admin.sql

-- create "sp_lead_owner_ok" function
CREATE FUNCTION "sp_lead_owner_ok" ("p_owner" uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
SELECT sp_is_sales_admin() OR (p_owner = auth.uid() AND sp_can('use_price_calculator'));
$$;
