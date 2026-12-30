-- atlas:import sm_can.sql
-- atlas:import sm_end_expired.sql
-- atlas:import mf_add_request.sql
-- atlas:import ../tables/sm_block_lines.sql

-- create "sm_ask_work_order" function
CREATE FUNCTION "sm_ask_work_order" ("p_customer" text, "p_lines" jsonb, "p_needed" date DEFAULT NULL, "p_note" text DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_year text := to_char(timezone('Asia/Kolkata', now()), 'YYYY');
  v_n integer;
  v_id uuid;
BEGIN
  IF NOT sm_can('block') THEN
    RAISE EXCEPTION 'Only the sales team sends orders.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_customer IS NULL OR length(btrim(p_customer)) = 0 THEN
    RAISE EXCEPTION 'Type the dealer or customer name.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM sm_end_expired();
  IF p_lines IS NOT NULL AND jsonb_typeof(p_lines) = 'array' AND EXISTS (SELECT 1 FROM sm_units u JOIN jsonb_array_elements(p_lines) l ON (l->>'pack_model_id')::uuid = u.pack_model_id
              WHERE u.status = 'in_stock' AND u.block_id IS NULL AND NOT u.reserved) THEN
    RAISE EXCEPTION 'There is free stock now. Check the stock again and block it first.' USING ERRCODE = 'check_violation';
  END IF;
  SELECT COALESCE(max(substring(number FROM 9)::integer), 0) + 1 INTO v_n FROM sm_blocks WHERE number LIKE 'BL-' || v_year || '-%';
  INSERT INTO sm_blocks (number, customer_name, note, status, expires_at, confirmed_at)
  VALUES ('BL-' || v_year || '-' || lpad(v_n::text, GREATEST(4, length(v_n::text)), '0'), btrim(p_customer), NULLIF(btrim(p_note), ''), 'confirmed', now(), now())
  RETURNING id INTO v_id;
  PERFORM mf_add_request('customer', p_customer, NULL, p_needed, p_note, p_lines, v_id);
  INSERT INTO sm_block_lines (block_id, pack_model_id, wanted, blocked)
  SELECT v_id, l.pack_model_id, l.quantity, 0 FROM mf_request_lines l JOIN mf_requests r ON r.id = l.request_id WHERE r.block_id = v_id;
  RETURN v_id;
END;
$$;
-- set comment to function: "sm_ask_work_order"
COMMENT ON FUNCTION "sm_ask_work_order" IS 'Supermarket, sales: an order with nothing free in stock: confirmed at once, with a work order request for all of it. Lines [{pack_model_id, quantity}].';
