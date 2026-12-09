-- create "request_client_ip" function
CREATE FUNCTION "request_client_ip" () RETURNS inet LANGUAGE plpgsql STABLE SET "search_path" = public AS $$
DECLARE
  headers JSON := NULLIF(current_setting('request.headers', true), '')::json;
  raw TEXT := trim(COALESCE(headers ->> 'cf-connecting-ip', ''));
BEGIN
  IF raw = '' THEN
    RETURN NULL;
  END IF;
  RETURN raw::inet;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$$;
