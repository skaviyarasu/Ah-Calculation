-- atlas:import dl_check_card.sql
-- atlas:import dl_dealer.sql
-- atlas:import ../tables/dl_sales.sql

-- create "dl_add_card" function
CREATE FUNCTION "dl_add_card" ("p_sale" uuid, "p_card" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_sale dl_sales%ROWTYPE;
BEGIN
  SELECT * INTO v_sale FROM dl_sales WHERE id = p_sale AND cancelled_at IS NULL AND contact_id = dl_dealer() FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sale not found.' USING ERRCODE = 'no_data_found';
  END IF;
  PERFORM dl_check_card(v_sale.unit_id, p_card);
  UPDATE dl_sales SET card_path = p_card WHERE id = p_sale;
END;
$$;
-- set comment to function: "dl_add_card"
COMMENT ON FUNCTION "dl_add_card" IS 'Dealers: the photo of the signed warranty card for an older sale registered without it. A saved card does not change.';
