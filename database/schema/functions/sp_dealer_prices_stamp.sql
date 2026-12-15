-- create "sp_dealer_prices_stamp" function
CREATE FUNCTION "sp_dealer_prices_stamp" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := timezone('utc'::text, now());
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;
