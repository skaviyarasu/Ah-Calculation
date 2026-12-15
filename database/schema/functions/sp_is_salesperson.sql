-- atlas:import ../tables/user_roles.sql

-- create "sp_is_salesperson" function
CREATE FUNCTION "sp_is_salesperson" ("p_user" uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT EXISTS (
  SELECT 1 FROM user_roles ur
  WHERE ur.user_id = p_user
    AND (ur.role = 'admin' OR EXISTS (SELECT 1 FROM role_permissions rp WHERE rp.role = ur.role AND rp.permission = 'use_price_calculator' AND rp.resource = 'sales'))
);
$$;
