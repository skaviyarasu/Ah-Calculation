-- create "update_timestamp" function
CREATE FUNCTION "update_timestamp" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;
