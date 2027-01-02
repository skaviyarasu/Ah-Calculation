-- atlas:import ../tables/bi_dispatch_lines.sql
-- atlas:import ../tables/bi_order_prices.sql
-- atlas:import sm_can.sql
-- atlas:import sm_end_expired.sql
-- atlas:import sm_close_order.sql
-- atlas:import ../tables/sm_units.sql

-- create "sm_dispatch" function
CREATE FUNCTION "sm_dispatch" ("p_units" uuid[]) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_n integer;
  v_year text := to_char(timezone('Asia/Kolkata', now()), 'YYYY');
  v_from record;
  v_id uuid;
BEGIN
  IF NOT sm_can('manage') THEN
    RAISE EXCEPTION 'Only the production planner or production admin marks batteries dispatched.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM sm_end_expired();
  UPDATE sm_units u SET status = 'dispatched', ended_at = now(), ended_by = auth.uid()
   WHERE u.id = ANY (p_units) AND u.status = 'in_stock' AND u.stage = 'finished'
     AND (u.reserved OR EXISTS (SELECT 1 FROM sm_blocks b WHERE b.id = u.block_id AND b.status = 'confirmed'));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n = 0 OR v_n <> (SELECT count(DISTINCT x) FROM unnest(p_units) x) THEN
    RAISE EXCEPTION 'Only packed batteries of a confirmed order or a customer work order can be dispatched.' USING ERRCODE = 'check_violation';
  END IF;
  -- one dispatch to bill per order or customer work order
  FOR v_from IN SELECT DISTINCT u.block_id, CASE WHEN u.block_id IS NULL THEN p.work_order_id END AS work_order_id
                  FROM sm_units u LEFT JOIN mf_packs p ON p.id = u.mf_pack_id WHERE u.id = ANY (p_units) LOOP
    SELECT COALESCE(max(substring(number FROM 9)::integer), 0) + 1 INTO v_n FROM bi_dispatches WHERE number LIKE 'DS-' || v_year || '-%';
    INSERT INTO bi_dispatches (number, block_id, work_order_id, customer_name, contact_id)
    SELECT 'DS-' || v_year || '-' || lpad(v_n::text, GREATEST(4, length(v_n::text)), '0'), v_from.block_id, v_from.work_order_id,
           COALESCE((SELECT customer_name FROM sm_blocks WHERE id = v_from.block_id), (SELECT customer_name FROM mf_work_orders WHERE id = v_from.work_order_id)),
           (SELECT contact_id FROM sm_blocks WHERE id = v_from.block_id)
    RETURNING id INTO v_id;
    UPDATE sm_units u SET dispatch_id = v_id
     WHERE u.id = ANY (p_units) AND u.block_id IS NOT DISTINCT FROM v_from.block_id
       AND (v_from.block_id IS NOT NULL OR u.mf_pack_id IN (SELECT id FROM mf_packs WHERE work_order_id = v_from.work_order_id));
    INSERT INTO bi_dispatch_lines (dispatch_id, pack_model_id, quantity, unit_price, replacement_months, service_months, gst_pct)
    SELECT v_id, u.pack_model_id, count(*), (SELECT unit_price FROM bi_order_prices WHERE block_id = v_from.block_id AND pack_model_id = u.pack_model_id),
           (SELECT replacement_months FROM bi_order_prices WHERE block_id = v_from.block_id AND pack_model_id = u.pack_model_id),
           (SELECT service_months FROM bi_order_prices WHERE block_id = v_from.block_id AND pack_model_id = u.pack_model_id),
           COALESCE((SELECT r.gst_pct FROM sp_rates r JOIN sp_packs s ON s.chemistry = r.chemistry WHERE s.id = u.pack_model_id), 18)
      FROM sm_units u WHERE u.dispatch_id = v_id GROUP BY u.pack_model_id;
  END LOOP;
  PERFORM sm_close_order(b.block_id) FROM (SELECT DISTINCT block_id FROM sm_units WHERE id = ANY (p_units) AND block_id IS NOT NULL) b;
END;
$$;
-- set comment to function: "sm_dispatch"
COMMENT ON FUNCTION "sm_dispatch" IS 'Supermarket, production planner or admin: packed batteries of a confirmed order (or made for a customer work order) left the store. The order is dispatched when its last battery has left and none is still to be made. Each order or work order gets a dispatch to bill (bi_dispatches).';
