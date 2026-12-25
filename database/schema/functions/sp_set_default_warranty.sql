-- atlas:import sp_can.sql
-- atlas:import ../tables/sp_warranties.sql

-- create "sp_set_default_warranty" function
CREATE FUNCTION "sp_set_default_warranty" ("p_warranty_id" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT sp_can('manage_prices') THEN
    RAISE EXCEPTION 'Only the admin sets the default warranty.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM sp_warranties WHERE id = p_warranty_id AND active) THEN
    RAISE EXCEPTION 'Choose a warranty option that is in use.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE sp_warranties SET is_default = false WHERE is_default AND id <> p_warranty_id;
  UPDATE sp_warranties SET is_default = true WHERE id = p_warranty_id;
END;
$$;
