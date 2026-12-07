-- atlas:import ../tables/user_roles.sql

-- create "user_has_role" function
CREATE FUNCTION "user_has_role" ("check_user_id" uuid, "check_role" text) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM user_roles 
    WHERE user_id = check_user_id 
    AND role = check_role
  );
END;
$$;
