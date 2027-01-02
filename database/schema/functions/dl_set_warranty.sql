-- atlas:import dl_can.sql
-- atlas:import ../tables/sp_packs.sql

-- create "dl_set_warranty" function
CREATE FUNCTION "dl_set_warranty" ("p_model" uuid, "p_replacement" integer, "p_service" integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT dl_can('manage') THEN
    RAISE EXCEPTION 'Only the sales admin sets the warranty.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_replacement IS NULL OR p_service IS NULL OR p_replacement NOT BETWEEN 0 AND 240 OR p_service NOT BETWEEN 0 AND 240 OR p_replacement + p_service NOT BETWEEN 1 AND 240 THEN
    RAISE EXCEPTION 'Type the warranty in months (1 to 240 in all).' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE sp_packs SET warranty_months = p_replacement + p_service, replacement_months = p_replacement WHERE id = p_model;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Battery not found.' USING ERRCODE = 'no_data_found';
  END IF;
END;
$$;
-- set comment to function: "dl_set_warranty"
COMMENT ON FUNCTION "dl_set_warranty" IS 'Dealers, sales admin: warranty of a battery model, months of replacement and then months of service, for sales registered from now on; registered sales keep theirs.';
