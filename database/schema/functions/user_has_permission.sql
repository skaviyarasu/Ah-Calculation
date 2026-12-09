-- atlas:import ../tables/role_permissions.sql
-- atlas:import ../tables/user_roles.sql

-- create "user_has_permission" function
CREATE FUNCTION "user_has_permission" ("check_user_id" uuid, "check_permission" text, "check_resource" text DEFAULT NULL::text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  user_role TEXT;
BEGIN
  SELECT role INTO user_role
  FROM user_roles
  WHERE user_id = check_user_id
  ORDER BY 
    CASE role
      WHEN 'admin' THEN 1
      WHEN 'accountant' THEN 2
      WHEN 'creator' THEN 3
      WHEN 'verifier' THEN 4
      WHEN 'user' THEN 5
      ELSE 10
    END
  LIMIT 1;

  IF user_role IS NULL THEN
    user_role := 'user';
  END IF;

  RETURN EXISTS (
    SELECT 1 FROM role_permissions
    WHERE role = user_role
      AND permission = check_permission
      AND (check_resource IS NULL OR resource = check_resource)
  );
END;
$$;
