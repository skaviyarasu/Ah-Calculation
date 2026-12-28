-- atlas:import is_current_user_admin.sql

-- create "admin_disabled_users" function
CREATE FUNCTION "admin_disabled_users" () RETURNS TABLE ("user_id" uuid, "disabled_at" timestamptz, "disabled_roles" text[]) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT u.id,
       (u.raw_app_meta_data->>'disabled_at')::timestamptz,
       ARRAY(SELECT jsonb_array_elements_text(COALESCE(u.raw_app_meta_data->'disabled_roles', '[]'::jsonb)))
  FROM auth.users u
 WHERE is_current_user_admin() AND u.raw_app_meta_data ? 'disabled_at'
 ORDER BY 2 DESC;
$$;
-- set comment to function: "admin_disabled_users"
COMMENT ON FUNCTION "admin_disabled_users" IS 'KAN-256: for administrators, the users disabled in Admin Studio (edge function admin-manage-user: sign-in blocked, roles removed and kept here for Enable).';
