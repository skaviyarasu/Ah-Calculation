-- atlas:import ../tables/dl_sales.sql
-- atlas:import ../tables/sm_units.sql

-- create "dl_keep_warranty" function
CREATE FUNCTION "dl_keep_warranty" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM sm_units u JOIN dl_sales s ON s.unit_id = u.id AND s.cancelled_at IS NULL WHERE u.dispatch_id = NEW.dispatch_id AND u.pack_model_id = NEW.pack_model_id) THEN
    RAISE EXCEPTION 'The dealer has already sold a battery of this order with its warranty. The sales admin cancels that sale first, then the warranty can change.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
-- set comment to function: "dl_keep_warranty"
COMMENT ON FUNCTION "dl_keep_warranty" IS 'Dealers, internal: the warranty on the invoice and on the signed card of a sold battery stay the same. Trigger of bi_dispatch_lines.';
