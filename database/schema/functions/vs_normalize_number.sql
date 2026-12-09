-- create "vs_normalize_number" function
CREATE FUNCTION "vs_normalize_number" ("p_value" text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
-- Registration / chassis numbers: upper case, letters and digits only; empty -> NULL.
  SELECT nullif(regexp_replace(upper(coalesce(p_value, '')), '[^A-Z0-9]', '', 'g'), '')
$$;
