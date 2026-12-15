-- atlas:import sp_is_salesperson.sql
-- atlas:import is_current_user_admin.sql

-- create "sp_salespeople" function
CREATE FUNCTION "sp_salespeople" () RETURNS TABLE ("user_id" uuid, "name" text) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT u.id, COALESCE(NULLIF(u.raw_user_meta_data->>'full_name', ''), u.email, u.id::text)
  FROM auth.users u
 WHERE is_current_user_admin() AND sp_is_salesperson(u.id)
 ORDER BY 2;
$$;
