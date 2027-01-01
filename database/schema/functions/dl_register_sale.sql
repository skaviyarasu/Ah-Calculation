-- atlas:import dl_card_allowed.sql
-- atlas:import dl_check_customer.sql
-- atlas:import dl_dealer.sql
-- atlas:import dl_next_follow_up.sql
-- atlas:import ../tables/bi_dispatches.sql
-- atlas:import ../tables/dl_sales.sql
-- atlas:import ../tables/sm_units.sql
-- atlas:import ../tables/sp_warranties.sql

-- create "dl_register_sale" function
CREATE FUNCTION "dl_register_sale" ("p_unit" uuid, "p_sale" jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_dealer uuid := dl_dealer();
  v_today date := (timezone('Asia/Kolkata', now()))::date;
  v_name text := NULLIF(btrim(p_sale->>'name'), '');
  v_phone text := regexp_replace(COALESCE(p_sale->>'phone', ''), '[\s-]', '', 'g');
  v_address text := NULLIF(btrim(p_sale->>'address'), '');
  v_vehicle text := NULLIF(btrim(p_sale->>'vehicle'), '');
  v_card text := p_sale->>'card_path';
  v_sold date;
  v_left date;
  v_until date;
  v_warranty record;
  v_saved boolean := true;
  v_id uuid;
BEGIN
  IF v_dealer IS NULL THEN
    RAISE EXCEPTION 'Your login is not linked to a dealer yet. Ask Genie to link it.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- one sale per battery, also when two people save at once
  PERFORM 1 FROM sm_units WHERE id = p_unit FOR UPDATE;
  SELECT (timezone('Asia/Kolkata', d.dispatched_at))::date INTO v_left
    FROM sm_units u JOIN bi_dispatches d ON d.id = u.dispatch_id WHERE u.id = p_unit AND u.status = 'dispatched' AND d.contact_id = v_dealer;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Battery not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF EXISTS (SELECT 1 FROM dl_sales WHERE unit_id = p_unit AND cancelled_at IS NULL) THEN
    RAISE EXCEPTION 'The sale of this battery is already registered.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM dl_check_customer(v_name, v_phone, v_address, v_vehicle);
  BEGIN
    v_sold := (p_sale->>'sold_on')::date;
  EXCEPTION WHEN OTHERS THEN
    v_sold := NULL;
  END;
  IF v_sold IS NULL OR v_sold > v_today OR v_sold < v_left THEN
    RAISE EXCEPTION 'Check the date of sale: from the day the battery left Genie (%) until today.', to_char(v_left, 'DD-MM-YYYY') USING ERRCODE = 'check_violation';
  END IF;
  SELECT name, months INTO v_warranty FROM sp_warranties WHERE is_default AND active;
  IF v_warranty.months IS NULL THEN
    RAISE EXCEPTION 'Genie has not set the warranty period yet. Ask Genie, then register the sale.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_card IS NULL OR split_part(v_card, '/', 1) <> p_unit::text OR NOT dl_card_allowed(v_card, true) THEN
    RAISE EXCEPTION 'Add a photo of the signed warranty card.' USING ERRCODE = 'check_violation';
  END IF;
  IF to_regclass('storage.objects') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = ''dealer-warranty-cards'' AND name = $1)' INTO v_saved USING v_card;
  END IF;
  IF NOT v_saved THEN
    RAISE EXCEPTION 'The photo of the warranty card was not saved. Add it again.' USING ERRCODE = 'check_violation';
  END IF;
  v_until := (v_sold + make_interval(months => v_warranty.months) - interval '1 day')::date;
  INSERT INTO dl_sales (unit_id, contact_id, customer_name, customer_phone, customer_address, vehicle, sold_on, warranty_name, warranty_until, card_path, next_follow_up)
  VALUES (p_unit, v_dealer, v_name, v_phone, v_address, v_vehicle, v_sold, v_warranty.name, v_until, v_card, dl_next_follow_up(v_sold, GREATEST(v_sold, v_today - 1), v_until))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
-- set comment to function: "dl_register_sale"
COMMENT ON FUNCTION "dl_register_sale" IS 'Dealers: the dealer sold one of the own batteries: {name, phone, address, vehicle, sold_on, card_path}. The warranty (default option, its months) starts on the day of sale; the first follow-up is due 3 months later.';
