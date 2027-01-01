-- atlas:import dl_can.sql
-- atlas:import dl_dealer.sql
-- atlas:import ../tables/bi_dispatches.sql
-- atlas:import ../tables/dl_sales.sql
-- atlas:import ../tables/sm_units.sql

-- create "dl_card_allowed" function
CREATE FUNCTION "dl_card_allowed" ("p_name" text, "p_write" boolean) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF p_name IS NULL OR p_name !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$' THEN RETURN false; END IF;
  IF p_write THEN
    RETURN EXISTS (SELECT 1 FROM sm_units u JOIN bi_dispatches d ON d.id = u.dispatch_id
                    WHERE u.id = split_part(p_name, '/', 1)::uuid AND u.status = 'dispatched' AND d.contact_id = dl_dealer()
                      AND NOT EXISTS (SELECT 1 FROM dl_sales s WHERE s.unit_id = u.id AND s.cancelled_at IS NULL));
  END IF;
  RETURN EXISTS (SELECT 1 FROM dl_sales s WHERE s.card_path = p_name AND (dl_can('manage') OR (s.cancelled_at IS NULL AND s.contact_id = dl_dealer())));
EXCEPTION WHEN invalid_text_representation THEN
  RETURN false;
END;
$$;
-- set comment to function: "dl_card_allowed"
COMMENT ON FUNCTION "dl_card_allowed" IS 'May the signed-in user add (p_write) or see the warranty card photo with this file name (battery id / file)? Used by the storage policies of dealer-warranty-cards.';
