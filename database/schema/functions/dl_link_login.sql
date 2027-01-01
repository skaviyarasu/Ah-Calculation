-- atlas:import dl_can.sql
-- atlas:import ../tables/contacts.sql
-- atlas:import ../tables/dl_logins.sql
-- atlas:import ../tables/user_roles.sql

-- create "dl_link_login" function
CREATE FUNCTION "dl_link_login" ("p_user" uuid, "p_contact" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT dl_can('manage') THEN
    RAISE EXCEPTION 'Only the sales admin links a dealer login.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_contact IS NULL THEN
    DELETE FROM dl_logins WHERE user_id = p_user;
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = p_user AND role = 'dealer') THEN
    RAISE EXCEPTION 'This login does not have the Dealer role.' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM contacts WHERE id = p_contact AND contact_type = 'customer') THEN
    RAISE EXCEPTION 'Choose the dealer from the list.' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO dl_logins (user_id, contact_id) VALUES (p_user, p_contact)
  ON CONFLICT (user_id) DO UPDATE SET contact_id = EXCLUDED.contact_id, linked_by = auth.uid(), linked_at = now();
END;
$$;
-- set comment to function: "dl_link_login"
COMMENT ON FUNCTION "dl_link_login" IS 'Dealers, sales admin: this login belongs to this dealer (p_contact null = no longer). The administrator creates the login with the Dealer role first.';
