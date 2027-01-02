-- atlas:import ../tables/dl_logins.sql
-- atlas:import ../tables/user_roles.sql

-- create "dl_dealer" function
CREATE FUNCTION "dl_dealer" () RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT l.contact_id FROM dl_logins l JOIN user_roles r ON r.user_id = l.user_id AND r.role = 'dealer' WHERE l.user_id = auth.uid();
$$;
-- set comment to function: "dl_dealer"
COMMENT ON FUNCTION "dl_dealer" IS 'Dealers: the dealer the signed-in user belongs to (Dealer role and linked), else null.';
