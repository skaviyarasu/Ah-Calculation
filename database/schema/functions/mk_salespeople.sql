-- atlas:import mk_can.sql
-- atlas:import sp_is_salesperson.sql

-- create "mk_salespeople" function
CREATE FUNCTION "mk_salespeople" () RETURNS TABLE ("user_id" uuid, "name" text) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT u.id, COALESCE(NULLIF(u.raw_user_meta_data->>'full_name', ''), u.email, u.id::text)
  FROM auth.users u
 WHERE mk_can('admin_marketing') AND sp_is_salesperson(u.id)
 ORDER BY 2;
$$;
