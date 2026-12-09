-- atlas:import ../tables/vs_unit_tag_counter.sql
-- atlas:import ../tables/vs_units.sql

-- create "vs_units_before_write" function
CREATE FUNCTION "vs_units_before_write" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  n INTEGER;
BEGIN
  NEW.tag_no := nullif(upper(regexp_replace(trim(coalesce(NEW.tag_no, '')), '\s+', '', 'g')), '');
  NEW.manufacturer_serial := nullif(upper(trim(NEW.manufacturer_serial)), '');
  NEW.description := nullif(trim(NEW.description), '');
  IF TG_OP = 'INSERT' THEN
    IF NEW.tag_no IS NULL THEN
      -- Next free app tag (skips numbers already used by typed-in stickers).
      LOOP
        UPDATE vs_unit_tag_counter SET last_no = last_no + 1 WHERE id RETURNING last_no INTO n;
        NEW.tag_no := 'U-' || lpad(n::TEXT, greatest(6, length(n::TEXT)), '0');
        EXIT WHEN NOT EXISTS (SELECT 1 FROM vs_units u WHERE u.tag_no = NEW.tag_no);
      END LOOP;
      NEW.label_printed_at := NULL;
    ELSE
      -- A pre-printed sticker is already on the unit.
      NEW.label_printed_at := coalesce(NEW.label_printed_at, timezone('utc', now()));
    END IF;
  ELSIF NEW.tag_no IS DISTINCT FROM OLD.tag_no THEN
    RAISE EXCEPTION 'The tag of a unit cannot change';
  END IF;
  IF NEW.tag_no !~ '^[A-Z0-9][A-Z0-9-]{1,29}$' THEN
    RAISE EXCEPTION 'A tag is 2 to 30 letters, digits or dashes (got %)', NEW.tag_no;
  END IF;
  IF TG_OP = 'INSERT' AND EXISTS (SELECT 1 FROM vs_units u WHERE u.tag_no = NEW.tag_no) THEN
    RAISE EXCEPTION 'Tag % is already on another unit', NEW.tag_no;
  END IF;
  RETURN NEW;
END;
$$;
