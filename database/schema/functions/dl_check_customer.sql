
-- create "dl_check_customer" function
CREATE FUNCTION "dl_check_customer" ("p_name" text, "p_phone" text, "p_address" text, "p_vehicle" text) RETURNS void LANGUAGE plpgsql IMMUTABLE SET "search_path" = public AS $$
BEGIN
  IF p_name IS NULL OR length(p_name) > 120 THEN
    RAISE EXCEPTION 'Type the customer name.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_phone IS NULL OR p_phone !~ '^\+?[0-9]{10,15}$' THEN
    RAISE EXCEPTION 'Check the mobile number: 10 numbers.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_address IS NULL OR length(p_address) > 300 THEN
    RAISE EXCEPTION 'Type the customer address.' USING ERRCODE = 'check_violation';
  END IF;
  IF length(p_vehicle) > 80 THEN
    RAISE EXCEPTION 'The vehicle is too long.' USING ERRCODE = 'check_violation';
  END IF;
END;
$$;
-- set comment to function: "dl_check_customer"
COMMENT ON FUNCTION "dl_check_customer" IS 'Dealers, internal: customer details of a sale. Not callable by users.';
