-- atlas:import ../tables/contacts.sql
-- atlas:import ../tables/bi_order_prices.sql

-- create "bi_check_terms" function
CREATE FUNCTION "bi_check_terms" ("p_contact" uuid, "p_prices" jsonb, "p_warranty" jsonb, "p_models" uuid[]) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM contacts WHERE id = p_contact AND contact_type = 'customer') THEN
    RAISE EXCEPTION 'Choose the dealer or customer from the list.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_prices IS NULL OR jsonb_typeof(p_prices) <> 'object'
     OR EXISTS (SELECT 1 FROM unnest(p_models) m WHERE COALESCE(p_prices->>(m::text), '') !~ '^[0-9]{1,8}(\.[0-9]{1,2})?$' OR (p_prices->>(m::text))::numeric <= 0) THEN
    RAISE EXCEPTION 'Type the price of each battery before GST.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_warranty IS NULL OR jsonb_typeof(p_warranty) <> 'object'
     OR EXISTS (SELECT 1 FROM unnest(p_models) m WHERE COALESCE(p_warranty->(m::text)->>'replacement', '') !~ '^[0-9]{1,3}$' OR COALESCE(p_warranty->(m::text)->>'service', '') !~ '^[0-9]{1,3}$'
                   OR (p_warranty->(m::text)->>'replacement')::integer + (p_warranty->(m::text)->>'service')::integer NOT BETWEEN 1 AND 240) THEN
    RAISE EXCEPTION 'Type the warranty of each battery in months: replacement, then service (1 to 240 in all).' USING ERRCODE = 'check_violation';
  END IF;
END;
$$;
-- set comment to function: "bi_check_terms"
COMMENT ON FUNCTION "bi_check_terms" IS 'Billing, internal: a saved customer and for every model a price above 0 ({pack_model_id: price}) and a warranty ({pack_model_id: {replacement, service}}, months). Not callable by users.';
