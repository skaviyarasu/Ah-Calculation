-- atlas:import dl_can.sql
-- atlas:import ../tables/sp_packs.sql

-- create "dl_set_warranty" function
CREATE FUNCTION "dl_set_warranty" ("p_model" uuid, "p_months" integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT dl_can('manage') THEN
    RAISE EXCEPTION 'Only the sales admin sets the warranty.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_months IS NULL OR p_months NOT BETWEEN 1 AND 240 THEN
    RAISE EXCEPTION 'Type the warranty in months (1 to 240).' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE sp_packs SET warranty_months = p_months WHERE id = p_model;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Battery not found.' USING ERRCODE = 'no_data_found';
  END IF;
END;
$$;
-- set comment to function: "dl_set_warranty"
COMMENT ON FUNCTION "dl_set_warranty" IS 'Dealers, sales admin: warranty months of a battery model, for sales registered from now on; registered sales keep theirs.';
