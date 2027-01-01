-- atlas:import dl_dealer.sql
-- atlas:import dl_unit_dealer.sql
-- atlas:import ../tables/dl_entered.sql
-- atlas:import ../tables/sm_units.sql
-- atlas:import ../tables/sp_packs.sql

-- create "dl_add_old" function
CREATE FUNCTION "dl_add_old" ("p_model" uuid, "p_serials" text[]) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_dealer uuid := dl_dealer();
  v_serials text[] := ARRAY(SELECT btrim(s) FROM unnest(p_serials) s WHERE btrim(s) <> '');
  v_serial text;
  v_unit sm_units%ROWTYPE;
  v_known boolean;
  v_n integer;
BEGIN
  IF v_dealer IS NULL THEN
    RAISE EXCEPTION 'Your login is not linked to a dealer yet. Ask Genie to link it.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM sp_packs WHERE id = p_model) THEN
    RAISE EXCEPTION 'Choose the battery from the list.' USING ERRCODE = 'check_violation';
  END IF;
  IF cardinality(v_serials) NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Type the serial numbers (1 to 100 at a time).' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('sm_stock'));
  FOREACH v_serial IN ARRAY v_serials LOOP
    IF length(v_serial) > 60 THEN
      RAISE EXCEPTION 'Serial number % is too long.', left(v_serial, 20) USING ERRCODE = 'check_violation';
    END IF;
    SELECT * INTO v_unit FROM sm_units WHERE status <> 'removed' AND (upper(serial) = upper(v_serial) OR upper(number) = upper(v_serial)) LIMIT 1;
    v_known := FOUND;
    IF v_known AND dl_unit_dealer(v_unit.id) = v_dealer THEN
      RAISE EXCEPTION 'Serial number % is already in your list.', v_serial USING ERRCODE = 'unique_violation';
    END IF;
    IF v_known AND (v_unit.status <> 'dispatched' OR v_unit.dispatch_id IS NOT NULL OR dl_unit_dealer(v_unit.id) IS NOT NULL) THEN
      RAISE EXCEPTION 'Serial number % is already in Genie''s records. Ask Genie.', v_serial USING ERRCODE = 'unique_violation';
    END IF;
    IF NOT v_known THEN
      SELECT COALESCE(max(substring(number FROM 4)::integer), 0) + 1 INTO v_n FROM sm_units WHERE number LIKE 'OB-%';
      INSERT INTO sm_units (number, serial, pack_model_id, stage, status, ended_at, ended_by)
      VALUES ('OB-' || lpad(v_n::text, GREATEST(5, length(v_n::text)), '0'), v_serial, p_model, 'finished', 'dispatched', now(), auth.uid()) RETURNING * INTO v_unit;
    END IF;
    INSERT INTO dl_entered (unit_id, contact_id, was_known) VALUES (v_unit.id, v_dealer, v_known);
  END LOOP;
  RETURN cardinality(v_serials);
END;
$$;
-- set comment to function: "dl_add_old"
COMMENT ON FUNCTION "dl_add_old" IS 'Dealers: the dealer enters batteries from before the app by serial number (number OB-NNNNN in the supermarket, never in stock). A battery the supermarket knows as dispatched without a dealer is taken over with its own model. The sales admin checks them (dl_check_old).';
