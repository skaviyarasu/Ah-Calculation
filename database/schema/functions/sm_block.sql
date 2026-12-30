-- atlas:import sm_can.sql
-- atlas:import sm_end_expired.sql
-- atlas:import ../tables/sm_block_lines.sql

-- create "sm_block" function
CREATE FUNCTION "sm_block" ("p_customer" text, "p_lines" jsonb, "p_note" text DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_year text := to_char(timezone('Asia/Kolkata', now()), 'YYYY');
  v_n integer;
  v_id uuid;
  v_line record;
  v_got integer;
  v_model sp_packs%ROWTYPE;
BEGIN
  IF NOT sm_can('block') THEN
    RAISE EXCEPTION 'Only the sales team blocks stock.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_customer IS NULL OR length(btrim(p_customer)) = 0 THEN
    RAISE EXCEPTION 'Type the dealer or customer name.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'Add at least one battery.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM sm_end_expired();
  SELECT COALESCE(max(substring(number FROM 9)::integer), 0) + 1 INTO v_n FROM sm_blocks WHERE number LIKE 'BL-' || v_year || '-%';
  INSERT INTO sm_blocks (number, customer_name, note, expires_at)
  VALUES ('BL-' || v_year || '-' || lpad(v_n::text, GREATEST(4, length(v_n::text)), '0'), btrim(p_customer), NULLIF(btrim(p_note), ''), clock_timestamp() + interval '1 hour')
  RETURNING id INTO v_id;
  FOR v_line IN SELECT (l->>'pack_model_id')::uuid AS model, sum((l->>'wanted')::integer)::integer AS wanted, sum((l->>'block')::integer)::integer AS block
                  FROM jsonb_array_elements(p_lines) l GROUP BY 1 LOOP
    SELECT * INTO v_model FROM sp_packs WHERE id = v_line.model;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Choose each battery from the pack list.' USING ERRCODE = 'check_violation';
    END IF;
    IF v_line.wanted IS NULL OR v_line.block IS NULL OR v_line.wanted < 1 OR v_line.wanted > 500 OR v_line.block < 0 OR v_line.block > v_line.wanted THEN
      RAISE EXCEPTION 'Type how many of each battery (1 to 500).' USING ERRCODE = 'check_violation';
    END IF;
    INSERT INTO sm_block_lines (block_id, pack_model_id, wanted, blocked) VALUES (v_id, v_line.model, v_line.wanted, v_line.block);
    -- finished batteries first (they can leave at once), then the oldest
    UPDATE sm_units SET block_id = v_id
     WHERE id IN (SELECT id FROM sm_units
                   WHERE pack_model_id = v_line.model AND status = 'in_stock' AND block_id IS NULL AND NOT reserved
                   ORDER BY (stage = 'finished') DESC, created_at, number LIMIT v_line.block FOR UPDATE);
    GET DIAGNOSTICS v_got = ROW_COUNT;
    IF v_got < v_line.block THEN
      RAISE EXCEPTION 'Only % free now of % % V % Ah. Check the stock again.', v_got, v_model.chemistry, trim_scale(v_model.voltage_v), trim_scale(v_model.capacity_ah) USING ERRCODE = 'check_violation';
    END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM sm_units WHERE block_id = v_id) THEN
    RAISE EXCEPTION 'There is no free stock to block.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN v_id;
END;
$$;
-- set comment to function: "sm_block"
COMMENT ON FUNCTION "sm_block" IS 'Supermarket, sales: hold free stock for 1 hour for a dealer or customer; lines [{pack_model_id, wanted, block}]. Finished batteries first, then before packing. All or nothing when the stock changed meanwhile.';
