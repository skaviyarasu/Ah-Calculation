-- atlas:import is_staff.sql
-- atlas:import sm_can.sql
-- atlas:import ../tables/user_roles.sql

-- create "dl_can" function
CREATE FUNCTION "dl_can" ("p_what" text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT COALESCE(CASE p_what
  WHEN 'manage' THEN is_staff() AND sm_can('lead')
  WHEN 'dealer' THEN EXISTS (SELECT 1 FROM user_roles WHERE user_id = auth.uid() AND role = 'dealer')
  ELSE false END, false);
$$;
-- set comment to function: "dl_can"
COMMENT ON FUNCTION "dl_can" IS 'Dealers: manage (sales admin, administrator: all dealers, logins, cancel a sale) or dealer (has the Dealer role; sees the own batteries once linked).';
