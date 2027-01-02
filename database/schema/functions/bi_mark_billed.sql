-- atlas:import bi_can.sql
-- atlas:import ../tables/bi_dispatch_lines.sql

-- create "bi_mark_billed" function
CREATE FUNCTION "bi_mark_billed" ("p_dispatch" uuid, "p_invoice" text, "p_date" date) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT bi_can('bill') THEN
    RAISE EXCEPTION 'Only accounts fills in the invoice.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_invoice IS NULL OR length(btrim(p_invoice)) NOT BETWEEN 1 AND 40 THEN
    RAISE EXCEPTION 'Type the invoice number from Busy.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_date IS NULL OR p_date > (timezone('Asia/Kolkata', now()))::date THEN
    RAISE EXCEPTION 'Choose the invoice date (not in the future).' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('sm_stock'));
  IF EXISTS (SELECT 1 FROM bi_dispatch_lines WHERE dispatch_id = p_dispatch AND unit_price IS NULL) THEN
    RAISE EXCEPTION 'The price is missing. Ask the salesperson to add it first.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE bi_dispatches SET invoice_no = btrim(p_invoice), invoice_date = p_date, billed_at = now(), billed_by = auth.uid() WHERE id = p_dispatch;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dispatch not found.' USING ERRCODE = 'no_data_found';
  END IF;
END;
$$;
-- set comment to function: "bi_mark_billed"
COMMENT ON FUNCTION "bi_mark_billed" IS 'Billing, accounts: number and date of the invoice made in Busy; again to correct them. One invoice may cover several dispatches.';
