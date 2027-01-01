-- atlas:import dl_can.sql
-- atlas:import dl_check_customer.sql
-- atlas:import dl_dealer.sql
-- atlas:import ../tables/dl_sales.sql

-- create "dl_change_customer" function
CREATE FUNCTION "dl_change_customer" ("p_sale" uuid, "p_customer" jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_name text := NULLIF(btrim(p_customer->>'name'), '');
  v_phone text := regexp_replace(COALESCE(p_customer->>'phone', ''), '[\s-]', '', 'g');
  v_address text := NULLIF(btrim(p_customer->>'address'), '');
  v_vehicle text := NULLIF(btrim(p_customer->>'vehicle'), '');
BEGIN
  PERFORM dl_check_customer(v_name, v_phone, v_address, v_vehicle);
  UPDATE dl_sales SET customer_name = v_name, customer_phone = v_phone, customer_address = v_address, vehicle = v_vehicle
   WHERE id = p_sale AND cancelled_at IS NULL AND (dl_can('manage') OR contact_id = dl_dealer());
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sale not found.' USING ERRCODE = 'no_data_found';
  END IF;
END;
$$;
-- set comment to function: "dl_change_customer"
COMMENT ON FUNCTION "dl_change_customer" IS 'Dealers: the dealer (own sales) or sales admin corrects {name, phone, address, vehicle}. Date, battery and card do not change: cancel the sale instead.';
