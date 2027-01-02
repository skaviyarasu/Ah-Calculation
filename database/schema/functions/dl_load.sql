-- atlas:import dl_can.sql
-- atlas:import dl_unit_dealer.sql
-- atlas:import ../tables/contacts.sql
-- atlas:import ../tables/dl_entered.sql
-- atlas:import ../tables/sm_units.sql
-- atlas:import ../tables/sp_packs.sql

-- create "dl_load" function
CREATE FUNCTION "dl_load" ("p_contact" uuid, "p_model" uuid, "p_serials" text[], "p_replacement" integer, "p_service" integer) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_serials text[] := ARRAY(SELECT btrim(s) FROM unnest(p_serials) s WHERE btrim(s) <> '');
  v_serial text;
  v_unit sm_units%ROWTYPE;
  v_known boolean;
  v_n integer;
BEGIN
  IF NOT dl_can('manage') THEN
    RAISE EXCEPTION 'Only the sales admin loads batteries for a dealer.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM contacts WHERE id = p_contact AND contact_type = 'customer') THEN
    RAISE EXCEPTION 'Choose the dealer from the list.' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM sp_packs WHERE id = p_model) THEN
    RAISE EXCEPTION 'Choose the battery from the list.' USING ERRCODE = 'check_violation';
  END IF;
  IF cardinality(v_serials) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'Type the serial numbers (1 to 500 at a time).' USING ERRCODE = 'check_violation';
  END IF;
  IF p_replacement IS NULL OR p_service IS NULL OR p_replacement NOT BETWEEN 0 AND 240 OR p_service NOT BETWEEN 0 AND 240 OR p_replacement + p_service NOT BETWEEN 1 AND 240 THEN
    RAISE EXCEPTION 'Type the warranty in months: replacement, then service (1 to 240 in all).' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('sm_stock'));
  FOREACH v_serial IN ARRAY v_serials LOOP
    IF length(v_serial) > 60 THEN
      RAISE EXCEPTION 'Serial number % is too long.', left(v_serial, 20) USING ERRCODE = 'check_violation';
    END IF;
    SELECT * INTO v_unit FROM sm_units WHERE status <> 'removed' AND (upper(serial) = upper(v_serial) OR upper(number) = upper(v_serial)) LIMIT 1;
    v_known := FOUND;
    IF v_known AND v_unit.status = 'in_stock' THEN
      RAISE EXCEPTION 'Serial number % is still in stock in the Supermarket. Nothing was loaded.', v_serial USING ERRCODE = 'unique_violation';
    END IF;
    IF v_known AND (v_unit.dispatch_id IS NOT NULL OR dl_unit_dealer(v_unit.id) IS NOT NULL) THEN
      RAISE EXCEPTION 'Serial number % is already with a dealer or dispatched. Nothing was loaded.', v_serial USING ERRCODE = 'unique_violation';
    END IF;
    IF NOT v_known THEN
      SELECT COALESCE(max(substring(number FROM 4)::integer), 0) + 1 INTO v_n FROM sm_units WHERE number LIKE 'OB-%';
      INSERT INTO sm_units (number, serial, pack_model_id, stage, status, ended_at, ended_by)
      VALUES ('OB-' || lpad(v_n::text, GREATEST(5, length(v_n::text)), '0'), v_serial, p_model, 'finished', 'dispatched', now(), auth.uid()) RETURNING * INTO v_unit;
    END IF;
    INSERT INTO dl_entered (unit_id, contact_id, was_known, replacement_months, service_months) VALUES (v_unit.id, p_contact, v_known, p_replacement, p_service);
  END LOOP;
  RETURN cardinality(v_serials);
END;
$$;
-- set comment to function: "dl_load"
COMMENT ON FUNCTION "dl_load" IS 'Dealers, sales admin: batteries sold to a dealer before the app, by serial number (number OB-NNNNN in the supermarket, never in stock), all with this warranty. All or nothing. A battery the supermarket knows as dispatched without a dealer is given to the dealer with its own model.';
