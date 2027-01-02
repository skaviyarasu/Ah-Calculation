-- atlas:import ../tables/user_roles.sql

-- create "is_staff" function
CREATE FUNCTION "is_staff" () RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT EXISTS (SELECT 1 FROM user_roles WHERE user_id = auth.uid() AND role <> 'dealer')
   AND NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = auth.uid() AND role = 'dealer');
$$;
-- set comment to function: "is_staff"
COMMENT ON FUNCTION "is_staff" IS 'Signed in, with at least one role, and not a dealer. Accounting and inventory data is for staff only.';
