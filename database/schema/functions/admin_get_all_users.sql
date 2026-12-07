-- atlas:import ../tables/user_roles.sql

-- create "admin_get_all_users" function
CREATE FUNCTION "admin_get_all_users" () RETURNS TABLE ("user_id" uuid, "email" text, "full_name" text, "last_sign_in" timestamptz, "created_at" timestamptz) LANGUAGE sql SECURITY DEFINER SET "search_path" = public AS $$
SELECT
    u.id AS user_id,
    u.email,
    COALESCE(u.raw_user_meta_data->>'full_name', '') AS full_name,
    u.last_sign_in_at AS last_sign_in,
    u.created_at
  FROM auth.users u
  WHERE EXISTS (
    SELECT 1
    FROM user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role = 'admin'
  )
  ORDER BY u.created_at DESC;
$$;
-- set comment to function: "admin_get_all_users"
COMMENT ON FUNCTION "admin_get_all_users" IS 'Returns basic directory information (id, email, full_name, last_sign_in) for all Supabase auth users. Restricted to application admins.';
