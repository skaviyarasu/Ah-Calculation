-- atlas:import cell_grouping_request_from_office.sql
-- atlas:import cell_grouping_is_admin.sql
-- atlas:import request_client_ip.sql
-- atlas:import ../tables/cell_grouping_office_ips.sql

-- create "cell_grouping_office_status" function
CREATE FUNCTION "cell_grouping_office_status" () RETURNS json LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT json_build_object(
    'configured', EXISTS (SELECT 1 FROM cell_grouping_office_ips),
    'from_office', cell_grouping_request_from_office(),
    'is_admin', cell_grouping_is_admin(),
    'client_ip', host(request_client_ip()),
    'ip_headers', CASE WHEN cell_grouping_is_admin() THEN (
      SELECT json_object_agg(key, value)
      FROM json_each_text(NULLIF(current_setting('request.headers', true), '')::json)
      WHERE key IN ('cf-connecting-ip', 'x-forwarded-for', 'x-real-ip', 'true-client-ip', 'x-client-ip')
    ) END
  );
$$;
