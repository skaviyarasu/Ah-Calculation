-- create "update_updated_at_column" function
CREATE FUNCTION "update_updated_at_column" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = TIMEZONE('utc'::text, NOW());
  RETURN NEW;
END;
$$;
