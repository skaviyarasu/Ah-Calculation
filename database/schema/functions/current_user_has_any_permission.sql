-- atlas:import ../tables/role_permissions.sql
-- atlas:import ../tables/user_roles.sql

-- create "current_user_has_any_permission" function
CREATE FUNCTION "current_user_has_any_permission" ("check_permission" text, "check_resource" text DEFAULT NULL::text) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM user_roles ur
    JOIN role_permissions rp ON rp.role = ur.role
    WHERE ur.user_id = auth.uid()
      AND rp.permission = check_permission
      AND (check_resource IS NULL OR rp.resource = check_resource)
  );
END;
$$;
