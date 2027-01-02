-- atlas:import bi_can.sql
-- atlas:import bi_check_terms.sql
-- atlas:import ../tables/bi_dispatch_lines.sql

-- create "bi_set_dispatch_terms" function
CREATE FUNCTION "bi_set_dispatch_terms" ("p_dispatch" uuid, "p_contact" uuid, "p_prices" jsonb, "p_warranty" jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_row bi_dispatches%ROWTYPE;
BEGIN
  IF NOT bi_can('price') THEN
    RAISE EXCEPTION 'Only the sales admin sets this price.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('sm_stock'));
  SELECT * INTO v_row FROM bi_dispatches WHERE id = p_dispatch;
  IF NOT FOUND OR v_row.work_order_id IS NULL THEN
    RAISE EXCEPTION 'Dispatch not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_row.billed_at IS NOT NULL THEN
    RAISE EXCEPTION 'This dispatch is already billed.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM bi_check_terms(p_contact, p_prices, p_warranty, ARRAY(SELECT pack_model_id FROM bi_dispatch_lines WHERE dispatch_id = p_dispatch));
  UPDATE bi_dispatches SET contact_id = p_contact WHERE id = p_dispatch;
  UPDATE bi_dispatch_lines SET unit_price = (p_prices->>(pack_model_id::text))::numeric,
         replacement_months = (p_warranty->(pack_model_id::text)->>'replacement')::integer, service_months = (p_warranty->(pack_model_id::text)->>'service')::integer WHERE dispatch_id = p_dispatch;
END;
$$;
-- set comment to function: "bi_set_dispatch_terms"
COMMENT ON FUNCTION "bi_set_dispatch_terms" IS 'Billing, sales admin: customer, prices and warranty of a dispatch of a customer work order, which has no salesperson.';
