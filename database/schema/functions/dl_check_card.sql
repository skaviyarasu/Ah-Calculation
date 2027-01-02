-- atlas:import dl_card_allowed.sql

-- create "dl_check_card" function
CREATE FUNCTION "dl_check_card" ("p_unit" uuid, "p_card" text) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_saved boolean := true;
BEGIN
  IF p_card IS NULL OR split_part(p_card, '/', 1) <> p_unit::text OR NOT dl_card_allowed(p_card, true) THEN
    RAISE EXCEPTION 'Add a photo of the signed warranty card.' USING ERRCODE = 'check_violation';
  END IF;
  IF to_regclass('storage.objects') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = ''dealer-warranty-cards'' AND name = $1)' INTO v_saved USING p_card;
  END IF;
  IF NOT v_saved THEN
    RAISE EXCEPTION 'The photo of the warranty card was not saved. Add it again.' USING ERRCODE = 'check_violation';
  END IF;
END;
$$;
-- set comment to function: "dl_check_card"
COMMENT ON FUNCTION "dl_check_card" IS 'Dealers, internal: the photo of the signed warranty card was uploaded for this battery. Not callable by users.';
