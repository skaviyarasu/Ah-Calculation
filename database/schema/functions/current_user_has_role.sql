-- atlas:import user_has_role.sql

-- create "current_user_has_role" function
CREATE FUNCTION "current_user_has_role" ("check_role" text) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER AS $$
BEGIN
  RETURN user_has_role(auth.uid(), check_role);
END;
$$;
