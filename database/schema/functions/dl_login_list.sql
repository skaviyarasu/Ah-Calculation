-- atlas:import dl_can.sql
-- atlas:import ../tables/dl_logins.sql
-- atlas:import ../tables/user_roles.sql

-- create "dl_login_list" function
CREATE FUNCTION "dl_login_list" () RETURNS TABLE ("user_id" uuid, "name" text, "email" text, "contact_id" uuid, "last_sign_in" timestamptz) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT u.id, COALESCE(NULLIF(u.raw_user_meta_data->>'full_name', ''), u.email), u.email::text, l.contact_id, u.last_sign_in_at
  FROM auth.users u JOIN user_roles r ON r.user_id = u.id AND r.role = 'dealer' LEFT JOIN dl_logins l ON l.user_id = u.id
 WHERE dl_can('manage');
$$;
-- set comment to function: "dl_login_list"
COMMENT ON FUNCTION "dl_login_list" IS 'Dealers, sales admin: every login with the Dealer role and the dealer it is linked to.';
