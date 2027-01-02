-- atlas:import bi_can.sql
-- atlas:import sm_can.sql
-- atlas:import ../tables/contacts.sql

-- create "bi_save_customer" function
CREATE FUNCTION "bi_save_customer" ("p_id" uuid, "p_customer" jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_name text := NULLIF(btrim(p_customer->>'name'), '');
  v_person text := NULLIF(btrim(p_customer->>'person'), '');
  v_phone text := NULLIF(regexp_replace(COALESCE(p_customer->>'phone', ''), '[\s-]', '', 'g'), '');
  v_gstin text := NULLIF(upper(regexp_replace(COALESCE(p_customer->>'gstin', ''), '\s', '', 'g')), '');
  v_address text := NULLIF(btrim(p_customer->>'address'), '');
  v_city text := NULLIF(btrim(p_customer->>'city'), '');
  v_state text := NULLIF(btrim(p_customer->>'state'), '');
  v_pin text := NULLIF(btrim(p_customer->>'pin'), '');
  v_same text;
  v_id uuid;
BEGIN
  IF NOT (bi_can('view') OR (p_id IS NULL AND sm_can('block'))) THEN
    RAISE EXCEPTION 'Only accounts or the sales admin changes a customer.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_name IS NULL OR length(v_name) > 120 THEN
    RAISE EXCEPTION 'Type the dealer or customer name.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_phone !~ '^\+?[0-9]{7,15}$' THEN
    RAISE EXCEPTION 'Check the phone number.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_gstin !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$' THEN
    RAISE EXCEPTION 'Check the GSTIN: 15 letters and numbers, as on the GST certificate.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_pin !~ '^[1-9][0-9]{5}$' THEN
    RAISE EXCEPTION 'Check the PIN code: 6 numbers.' USING ERRCODE = 'check_violation';
  END IF;
  IF length(v_person) > 120 OR length(v_address) > 300 OR length(v_city) > 80 OR length(v_state) > 80 THEN
    RAISE EXCEPTION 'One of the lines is too long.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('bi_customer'));
  SELECT COALESCE(NULLIF(btrim(company_name), ''), contact_name) INTO v_same FROM contacts
   WHERE contact_type = 'customer' AND id IS DISTINCT FROM p_id AND status IS DISTINCT FROM 'archived'
     AND (upper(btrim(gstin)) = v_gstin OR lower(COALESCE(NULLIF(btrim(company_name), ''), contact_name)) = lower(v_name)) LIMIT 1;
  IF v_same IS NOT NULL THEN
    RAISE EXCEPTION '% is already in the customer list. Choose it there.', v_same USING ERRCODE = 'check_violation';
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO contacts (contact_type, company_name, contact_name, phone, gstin, address_line1, city, state, postal_code, created_by)
    VALUES ('customer', v_name, COALESCE(v_person, v_name), v_phone, v_gstin, v_address, v_city, v_state, v_pin, auth.uid()) RETURNING id INTO v_id;
  ELSE
    UPDATE contacts SET company_name = v_name, contact_name = COALESCE(v_person, contact_name), phone = v_phone, gstin = v_gstin,
           address_line1 = v_address, city = v_city, state = v_state, postal_code = v_pin, updated_at = now()
     WHERE id = p_id AND contact_type = 'customer' RETURNING id INTO v_id;
    IF v_id IS NULL THEN
      RAISE EXCEPTION 'Customer not found.' USING ERRCODE = 'no_data_found';
    END IF;
  END IF;
  RETURN v_id;
END;
$$;
-- set comment to function: "bi_save_customer"
COMMENT ON FUNCTION "bi_save_customer" IS 'Billing: a dealer or customer in the customer list (contacts): {name, person, phone, gstin, address, city, state, pin}. Sales adds one (p_id null); accounts and the sales admin also correct one. The same name or GSTIN is refused.';
