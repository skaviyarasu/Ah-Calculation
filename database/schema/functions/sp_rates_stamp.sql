-- create "sp_rates_stamp" function
CREATE FUNCTION "sp_rates_stamp" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := timezone('utc'::text, now());
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;
