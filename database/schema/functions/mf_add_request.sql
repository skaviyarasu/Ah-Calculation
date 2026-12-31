-- atlas:import ../tables/mf_request_lines.sql

-- create "mf_add_request" function
CREATE FUNCTION "mf_add_request" ("p_kind" text, "p_customer" text, "p_phone" text, "p_needed" date, "p_note" text, "p_lines" jsonb, "p_block" uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_year text := to_char(timezone('Asia/Kolkata', now()), 'YYYY');
  v_n integer;
  v_id uuid;
  v_gone text;
BEGIN
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'Add at least one battery.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_needed < (timezone('Asia/Kolkata', now()))::date THEN
    RAISE EXCEPTION 'The date cannot be in the past.' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_lines) l WHERE NOT EXISTS (SELECT 1 FROM sp_packs s WHERE s.id = (l->>'pack_model_id')::uuid)) THEN
    RAISE EXCEPTION 'Choose each battery from the pack list.' USING ERRCODE = 'check_violation';
  END IF;
  SELECT s.chemistry || ' ' || trim_scale(s.voltage_v) || ' V ' || trim_scale(s.capacity_ah) || ' Ah' INTO v_gone
    FROM jsonb_array_elements(p_lines) l JOIN sp_packs s ON s.id = (l->>'pack_model_id')::uuid WHERE NOT s.active LIMIT 1;
  IF v_gone IS NOT NULL THEN
    RAISE EXCEPTION '% is no longer made. Order only what is in stock.', v_gone USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_lines) l WHERE COALESCE((l->>'quantity')::integer, 0) NOT BETWEEN 1 AND 500)
     OR (SELECT sum((l->>'quantity')::integer) FROM jsonb_array_elements(p_lines) l) > 500 THEN
    RAISE EXCEPTION 'A work order holds 1 to 500 batteries.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('mf_request_number'));
  SELECT COALESCE(max(substring(number FROM 9)::integer), 0) + 1 INTO v_n FROM mf_requests WHERE number LIKE 'WR-' || v_year || '-%';
  INSERT INTO mf_requests (number, kind, customer_name, customer_phone, needed_on, note, block_id)
  VALUES ('WR-' || v_year || '-' || lpad(v_n::text, GREATEST(4, length(v_n::text)), '0'), p_kind, NULLIF(btrim(p_customer), ''),
          NULLIF(regexp_replace(COALESCE(p_phone, ''), '[\s-]', '', 'g'), ''), p_needed, NULLIF(btrim(p_note), ''), p_block)
  RETURNING id INTO v_id;
  INSERT INTO mf_request_lines (request_id, pack_model_id, quantity)
  SELECT v_id, (l->>'pack_model_id')::uuid, sum((l->>'quantity')::integer) FROM jsonb_array_elements(p_lines) l GROUP BY 2;
  RETURN v_id;
END;
$$;
-- set comment to function: "mf_add_request"
COMMENT ON FUNCTION "mf_add_request" IS 'Work order requests, internal: writes one request with its batteries [{pack_model_id, quantity}]. The caller checks the right. Not callable by users.';
