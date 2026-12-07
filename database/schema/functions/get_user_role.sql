-- atlas:import ../tables/user_roles.sql

-- create "get_user_role" function
CREATE FUNCTION "get_user_role" ("check_user_id" uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER AS $$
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

  RETURN COALESCE(user_role, 'user');
END;
$$;
