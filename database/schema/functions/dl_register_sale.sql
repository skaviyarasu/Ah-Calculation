-- atlas:import dl_check_card.sql
-- atlas:import dl_check_customer.sql
-- atlas:import dl_dealer.sql
-- atlas:import dl_next_follow_up.sql
-- atlas:import dl_unit_dealer.sql
-- atlas:import ../tables/bi_dispatch_lines.sql
-- atlas:import ../tables/bi_dispatches.sql
-- atlas:import ../tables/dl_entered.sql
-- atlas:import ../tables/dl_sales.sql
-- atlas:import ../tables/sm_units.sql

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
  v_entered date;
  v_months integer;
  v_replace integer;
  v_id uuid;
BEGIN
  IF v_dealer IS NULL THEN
    RAISE EXCEPTION 'Your login is not linked to a dealer yet. Ask Genie to link it.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- one sale per battery, also when two people save at once
  PERFORM 1 FROM sm_units WHERE id = p_unit FOR UPDATE;
  IF dl_unit_dealer(p_unit) IS DISTINCT FROM v_dealer THEN
    RAISE EXCEPTION 'Battery not found.' USING ERRCODE = 'no_data_found';
  END IF;
  SELECT (timezone('Asia/Kolkata', d.dispatched_at))::date, (timezone('Asia/Kolkata', e.entered_at))::date, COALESCE(e.replacement_months + e.service_months, l.replacement_months + l.service_months), COALESCE(e.replacement_months, l.replacement_months) INTO v_left, v_entered, v_months, v_replace
    FROM sm_units u LEFT JOIN bi_dispatches d ON d.id = u.dispatch_id
    LEFT JOIN bi_dispatch_lines l ON l.dispatch_id = u.dispatch_id AND l.pack_model_id = u.pack_model_id
    LEFT JOIN dl_entered e ON e.unit_id = u.id WHERE u.id = p_unit;
  IF EXISTS (SELECT 1 FROM dl_sales WHERE unit_id = p_unit AND cancelled_at IS NULL) THEN
    RAISE EXCEPTION 'The sale of this battery is already registered.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM dl_check_customer(v_name, v_phone, v_address, v_vehicle);
  BEGIN
    v_sold := (p_sale->>'sold_on')::date;
  EXCEPTION WHEN OTHERS THEN
    v_sold := NULL;
  END;
  IF v_entered IS NOT NULL THEN
    IF v_sold IS NULL OR v_sold > v_today OR v_sold < v_today - 3650 THEN
      RAISE EXCEPTION 'Check the date of sale: today or earlier.' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF v_sold IS NULL OR v_sold > v_today OR v_sold < v_left THEN
    RAISE EXCEPTION 'Check the date of sale: from the day the battery left Genie (%) until today.', to_char(v_left, 'DD-MM-YYYY') USING ERRCODE = 'check_violation';
  END IF;
  IF v_months IS NULL THEN
    RAISE EXCEPTION 'Genie has not set the warranty of this battery yet. Ask Genie, then register the sale.' USING ERRCODE = 'check_violation';
  END IF;
  -- an older sale, from before the battery was loaded, may be without the card
  IF v_card IS NOT NULL OR v_entered IS NULL OR v_sold >= v_entered THEN
    PERFORM dl_check_card(p_unit, v_card);
  END IF;
  v_until := (v_sold + make_interval(months => v_months) - interval '1 day')::date;
  INSERT INTO dl_sales (unit_id, contact_id, customer_name, customer_phone, customer_address, vehicle, sold_on, warranty_months, warranty_until, replacement_until, card_path, next_follow_up)
  VALUES (p_unit, v_dealer, v_name, v_phone, v_address, v_vehicle, v_sold, v_months, v_until, CASE WHEN v_replace > 0 THEN (v_sold + make_interval(months => v_replace) - interval '1 day')::date END, v_card, dl_next_follow_up(v_sold, GREATEST(v_sold, v_today - 1), v_until))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
-- set comment to function: "dl_register_sale"
COMMENT ON FUNCTION "dl_register_sale" IS 'Dealers: the dealer sold one of the own batteries: {name, phone, address, vehicle, sold_on, card_path}. The warranty (of its order, or typed when it was loaded) starts on the day of sale; the first follow-up is due 3 months later. Without the card only for a battery from before the app, sold before the day it was loaded.';
