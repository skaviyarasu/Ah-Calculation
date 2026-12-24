-- create "mk_expo_leads_keep_handed" function
CREATE FUNCTION "mk_expo_leads_keep_handed" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.handed_over_at IS NOT NULL THEN
    RAISE EXCEPTION 'This lead was handed to Sales and cannot be removed.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN OLD;
END;
$$;
