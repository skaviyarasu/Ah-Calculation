-- atlas:import sp_can.sql
-- atlas:import sp_lead_owner_ok.sql
-- atlas:import ../tables/sp_orders.sql
-- atlas:import ../tables/sp_order_lines.sql
-- atlas:import ../tables/sp_rates.sql
-- atlas:import ../tables/sp_leads.sql

-- create "sp_place_order" function
CREATE FUNCTION "sp_place_order" ("p_lead_id" uuid, "p_order_date" date, "p_value" numeric, "p_note" text, "p_lines" jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_lead sp_leads%ROWTYPE;
  v_order uuid;
  v_line jsonb;
  v_pack sp_packs%ROWTYPE;
  v_qty integer;
  v_rate numeric;
  v_kwh numeric := 0;
  v_list numeric := 0;
  v_unpriced boolean := false;
  v_seen uuid[] := '{}';
BEGIN
  IF NOT sp_can('use_price_calculator') THEN
    RAISE EXCEPTION 'You do not have access to sales.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO v_lead FROM sp_leads WHERE id = p_lead_id;
  IF NOT FOUND OR NOT sp_lead_owner_ok(v_lead.owner_id) THEN
    RAISE EXCEPTION 'Lead not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF p_value IS NULL OR p_value <= 0 THEN
    RAISE EXCEPTION 'Type the order value before GST.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_order_date IS NULL OR p_order_date > (timezone('Asia/Kolkata'::text, now()))::date + 1 THEN
    RAISE EXCEPTION 'The order date cannot be in the future.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'Add at least one battery to the order.' USING ERRCODE = 'check_violation';
  END IF;

  -- check the lines and work out kWh and the price-list value first
  FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    SELECT * INTO v_pack FROM sp_packs WHERE id = (v_line->>'pack_id')::uuid;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'A battery on the order is not in the pack list.' USING ERRCODE = 'check_violation';
    END IF;
    IF v_pack.id = ANY (v_seen) THEN
      RAISE EXCEPTION 'A battery is on the order twice; add the quantities together.' USING ERRCODE = 'check_violation';
    END IF;
    v_seen := v_seen || v_pack.id;
    v_qty := (v_line->>'quantity')::integer;
    IF v_qty IS NULL OR v_qty < 1 OR v_qty > 1000000 THEN
      RAISE EXCEPTION 'Type how many of each battery (1 or more).' USING ERRCODE = 'check_violation';
    END IF;
    v_rate := NULL;
    SELECT rate_per_wh INTO v_rate FROM sp_rates WHERE chemistry = v_pack.chemistry;
    v_kwh := v_kwh + v_pack.voltage_v * v_pack.capacity_ah * v_qty / 1000;
    IF v_rate IS NULL THEN
      v_unpriced := true;
    ELSE
      v_list := v_list + round(v_pack.voltage_v * v_pack.capacity_ah * v_rate, 2) * v_qty;
    END IF;
  END LOOP;

  INSERT INTO sp_orders (lead_id, owner_id, order_date, value_excl_gst, list_value, kwh, is_repeat, note)
  VALUES (p_lead_id, v_lead.owner_id, p_order_date, round(p_value, 2), CASE WHEN v_unpriced THEN NULL ELSE v_list END, v_kwh,
          EXISTS (SELECT 1 FROM sp_orders o WHERE o.lead_id = p_lead_id),
          NULLIF(btrim(p_note), ''))
  RETURNING id INTO v_order;

  INSERT INTO sp_order_lines (order_id, pack_id, chemistry, voltage_v, capacity_ah, quantity, list_unit_price)
  SELECT v_order, p.id, p.chemistry, p.voltage_v, p.capacity_ah, (l->>'quantity')::integer,
         CASE WHEN r.rate_per_wh IS NULL THEN NULL ELSE round(p.voltage_v * p.capacity_ah * r.rate_per_wh, 2) END
    FROM jsonb_array_elements(p_lines) l
    JOIN sp_packs p ON p.id = (l->>'pack_id')::uuid
    LEFT JOIN sp_rates r ON r.chemistry = p.chemistry;

  IF v_lead.stage IS DISTINCT FROM 'customer' THEN
    UPDATE sp_leads SET stage = 'customer' WHERE id = p_lead_id;
  END IF;
  RETURN v_order;
END;
$$;
