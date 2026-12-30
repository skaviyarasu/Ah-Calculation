-- atlas:import sm_can.sql
-- atlas:import ../tables/sm_units.sql

-- create "sm_load" function
CREATE FUNCTION "sm_load" ("p_model" uuid, "p_stage" text, "p_quantity" integer, "p_serials" text[] DEFAULT NULL) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_n integer;
  v_serials text[] := ARRAY(SELECT btrim(s) FROM unnest(p_serials) WITH ORDINALITY AS x(s, i) WHERE btrim(s) <> '' ORDER BY i);
  v_twice text;
BEGIN
  IF NOT sm_can('manage') THEN
    RAISE EXCEPTION 'Only the production planner or production admin loads stock.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM sp_packs WHERE id = p_model AND active) THEN
    RAISE EXCEPTION 'Choose the battery from the pack list.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_stage IS NULL OR p_stage NOT IN ('before_packing', 'finished') THEN
    RAISE EXCEPTION 'Choose before packing or finished.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_quantity IS NULL OR p_quantity < 1 OR p_quantity > 500 THEN
    RAISE EXCEPTION 'Type how many (1 to 500).' USING ERRCODE = 'check_violation';
  END IF;
  IF cardinality(v_serials) > p_quantity THEN
    RAISE EXCEPTION 'There are more serial numbers than batteries.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('sm_stock'));
  SELECT s INTO v_twice FROM unnest(v_serials) s
   WHERE EXISTS (SELECT 1 FROM sm_units u WHERE u.status <> 'removed' AND (upper(u.serial) = upper(s) OR upper(u.number) = upper(s)))
      OR (SELECT count(*) FROM unnest(v_serials) t WHERE upper(t) = upper(s)) > 1 LIMIT 1;
  IF v_twice IS NOT NULL THEN
    RAISE EXCEPTION 'Serial number % is already there.', v_twice USING ERRCODE = 'unique_violation';
  END IF;
  SELECT COALESCE(max(substring(number FROM 4)::integer), 0) INTO v_n FROM sm_units WHERE number LIKE 'SM-%';
  INSERT INTO sm_units (number, serial, pack_model_id, stage, packed_at)
  SELECT 'SM-' || lpad((v_n + i)::text, GREATEST(5, length((v_n + i)::text)), '0'), v_serials[i], p_model, p_stage, CASE WHEN p_stage = 'finished' THEN now() END
    FROM generate_series(1, p_quantity) i;
  RETURN p_quantity;
END;
$$;
-- set comment to function: "sm_load"
COMMENT ON FUNCTION "sm_load" IS 'Supermarket, production planner or admin: load counted batteries by hand (first load or a correction): model, stage, quantity and optional serial numbers. Each gets its own number SM-NNNNN.';
