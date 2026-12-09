-- create "cell_grouping_key_hash" function
CREATE FUNCTION "cell_grouping_key_hash" ("p_key" text) RETURNS text LANGUAGE plpgsql IMMUTABLE SET "search_path" = public AS $$
BEGIN
  IF p_key IS NULL OR p_key !~ '^[0-9a-f]{64}$' THEN
    RETURN NULL;
  END IF;
  RETURN encode(extensions.digest(p_key, 'sha256'), 'hex');
END;
$$;
