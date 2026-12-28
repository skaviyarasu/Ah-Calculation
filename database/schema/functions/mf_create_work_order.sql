-- atlas:import mf_can.sql
-- atlas:import mf_pack_number.sql
-- atlas:import ../tables/mf_stage_logs.sql

-- create "mf_create_work_order" function
CREATE FUNCTION "mf_create_work_order" ("p_kind" text, "p_customer" text, "p_phone" text, "p_promised" date, "p_note" text, "p_lines" jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_year text := to_char(timezone('Asia/Kolkata', now()), 'YYYY');
  v_n integer;
  v_id uuid;
  v_first uuid;
  v_line jsonb;
  v_model sp_packs%ROWTYPE;
  v_qty integer;
  v_line_id uuid;
BEGIN
  IF NOT mf_can('manage_work_orders') THEN
    RAISE EXCEPTION 'Only the production planner or production admin creates work orders.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'Add at least one battery.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_promised IS NULL OR p_promised < (timezone('Asia/Kolkata', now()))::date THEN
    RAISE EXCEPTION 'The promised date cannot be in the past.' USING ERRCODE = 'check_violation';
  END IF;
  SELECT id INTO v_first FROM mf_stages WHERE on_line ORDER BY seq LIMIT 1;
  PERFORM pg_advisory_xact_lock(hashtext('mf_work_order_number'));
  SELECT COALESCE(max(substring(number FROM 9)::integer), 0) + 1 INTO v_n FROM mf_work_orders WHERE number LIKE 'WO-' || v_year || '-%';
  INSERT INTO mf_work_orders (number, kind, customer_name, customer_phone, promised_on, original_promised_on, note)
  VALUES ('WO-' || v_year || '-' || lpad(v_n::text, GREATEST(4, length(v_n::text)), '0'), p_kind, NULLIF(btrim(p_customer), ''),
          NULLIF(regexp_replace(COALESCE(p_phone, ''), '[\s-]', '', 'g'), ''), p_promised, p_promised, NULLIF(btrim(p_note), ''))
  RETURNING id INTO v_id;
  FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    SELECT * INTO v_model FROM sp_packs WHERE id = (v_line->>'pack_model_id')::uuid AND active;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Choose each battery from the pack list.' USING ERRCODE = 'check_violation';
    END IF;
    v_qty := (v_line->>'quantity')::integer;
    INSERT INTO mf_work_order_lines (work_order_id, pack_model_id, chemistry, voltage_v, capacity_ah, quantity)
    VALUES (v_id, v_model.id, v_model.chemistry, v_model.voltage_v, v_model.capacity_ah, v_qty)
    RETURNING id INTO v_line_id;
    FOR i IN 1..v_qty LOOP
      INSERT INTO mf_packs (number, work_order_id, line_id, stage_id, kwh)
      VALUES (mf_pack_number(v_id), v_id, v_line_id, v_first, round(v_model.voltage_v * v_model.capacity_ah / 1000, 3));
    END LOOP;
  END LOOP;
  IF (SELECT count(*) FROM mf_packs WHERE work_order_id = v_id) > 500 THEN
    RAISE EXCEPTION 'A work order holds at most 500 batteries.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN v_id;
END;
$$;
-- set comment to function: "mf_create_work_order"
COMMENT ON FUNCTION "mf_create_work_order" IS 'KAN-231, KAN-255 production planner or admin (manage_work_orders): new work order (customer or stock, promised date, lines [{pack_model_id, quantity}] from the pack list); one pack per battery released to the first line stage.';
