-- atlas:import request_client_ip.sql
-- atlas:import ../tables/cell_grouping_office_ips.sql

-- create "cell_grouping_request_from_office" function
CREATE FUNCTION "cell_grouping_request_from_office" () RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  configured BOOLEAN;
  ip INET;
BEGIN
  SELECT EXISTS (SELECT 1 FROM cell_grouping_office_ips) INTO configured;
  IF NOT configured THEN
    RETURN TRUE;                       -- restriction not switched on yet
  END IF;
  ip := request_client_ip();
  IF ip IS NULL THEN
    RETURN FALSE;                      -- unknown origin: treat as outside the office
  END IF;
  RETURN EXISTS (SELECT 1 FROM cell_grouping_office_ips WHERE ip <<= ip_range);
END;
$$;
