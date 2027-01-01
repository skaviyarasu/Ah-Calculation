-- atlas:import dl_can.sql
-- atlas:import ../tables/dl_sales.sql

-- create "dl_cancel_sale" function
CREATE FUNCTION "dl_cancel_sale" ("p_sale" uuid, "p_reason" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT dl_can('manage') THEN
    RAISE EXCEPTION 'Only the sales admin cancels a registered sale.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'Type why the sale is cancelled.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE dl_sales SET cancelled_at = now(), cancelled_by = auth.uid(), cancel_reason = btrim(p_reason), next_follow_up = NULL WHERE id = p_sale AND cancelled_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sale not found.' USING ERRCODE = 'no_data_found';
  END IF;
END;
$$;
-- set comment to function: "dl_cancel_sale"
COMMENT ON FUNCTION "dl_cancel_sale" IS 'Dealers, sales admin: a wrong or returned sale; the battery goes back to the dealer''s stock and can be registered again.';
