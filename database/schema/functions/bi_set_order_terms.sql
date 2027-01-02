-- atlas:import sm_can.sql
-- atlas:import bi_check_terms.sql
-- atlas:import ../tables/sm_block_lines.sql
-- atlas:import ../tables/bi_dispatch_lines.sql

-- create "bi_set_order_terms" function
CREATE FUNCTION "bi_set_order_terms" ("p_block" uuid, "p_contact" uuid, "p_prices" jsonb, "p_warranty" jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_block sm_blocks%ROWTYPE;
BEGIN
  -- one at a time with dispatch and billing
  PERFORM pg_advisory_xact_lock(hashtext('sm_stock'));
  SELECT * INTO v_block FROM sm_blocks WHERE id = p_block;
  IF NOT FOUND OR NOT (sm_can('lead') OR (sm_can('block') AND v_block.blocked_by = auth.uid())) THEN
    RAISE EXCEPTION 'Order not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_block.status NOT IN ('blocked', 'confirmed') AND NOT EXISTS (SELECT 1 FROM bi_dispatches WHERE block_id = p_block AND billed_at IS NULL) THEN
    RAISE EXCEPTION 'This order has ended and nothing of it is waiting for a bill.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM bi_check_terms(p_contact, p_prices, p_warranty, ARRAY(SELECT pack_model_id FROM sm_block_lines WHERE block_id = p_block));
  UPDATE sm_blocks SET contact_id = p_contact WHERE id = p_block;
  INSERT INTO bi_order_prices (block_id, pack_model_id, unit_price, replacement_months, service_months)
  SELECT p_block, l.pack_model_id, (p_prices->>(l.pack_model_id::text))::numeric, (p_warranty->(l.pack_model_id::text)->>'replacement')::integer, (p_warranty->(l.pack_model_id::text)->>'service')::integer FROM sm_block_lines l WHERE l.block_id = p_block
  ON CONFLICT (block_id, pack_model_id) DO UPDATE SET unit_price = EXCLUDED.unit_price, replacement_months = EXCLUDED.replacement_months, service_months = EXCLUDED.service_months, set_by = auth.uid(), set_at = now();
  UPDATE bi_dispatches SET contact_id = p_contact WHERE block_id = p_block AND billed_at IS NULL;
  UPDATE bi_dispatch_lines l SET unit_price = p.unit_price, replacement_months = p.replacement_months, service_months = p.service_months
    FROM bi_dispatches d, bi_order_prices p
   WHERE d.id = l.dispatch_id AND d.block_id = p_block AND d.billed_at IS NULL AND p.block_id = p_block AND p.pack_model_id = l.pack_model_id;
END;
$$;
-- set comment to function: "bi_set_order_terms"
COMMENT ON FUNCTION "bi_set_order_terms" IS 'Billing: the salesperson (or sales admin) sets the customer and the price of one battery before GST for each model of an order, {pack_model_id: price}, and its warranty, {pack_model_id: {replacement, service}} in months. Also changes what has left but is not billed yet; billed dispatches stay as they are.';
