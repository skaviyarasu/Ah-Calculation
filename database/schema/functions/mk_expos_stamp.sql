-- create "mk_expos_stamp" function
CREATE FUNCTION "mk_expos_stamp" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.created_by := OLD.created_by;
  NEW.created_at := OLD.created_at;
  NEW.updated_at := timezone('utc'::text, now());
  RETURN NEW;
END;
$$;
