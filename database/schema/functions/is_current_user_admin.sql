-- atlas:import ../tables/user_roles.sql

-- create "is_current_user_admin" function
CREATE FUNCTION "is_current_user_admin" () RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM user_roles 
    WHERE user_id = auth.uid() 
    AND role = 'admin'
  );
END;
$$;
