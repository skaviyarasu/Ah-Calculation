-- atlas:import mk_expo_lead_ok.sql
-- atlas:import ../tables/mk_expo_leads.sql
-- atlas:import ../tables/sp_leads.sql

-- create "mk_sales_progress" function
CREATE FUNCTION "mk_sales_progress" () RETURNS TABLE ("expo_lead_id" uuid, "salesperson" text, "stage" text, "stage_changed_at" timestamptz) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT e.id, COALESCE(NULLIF(u.raw_user_meta_data->>'full_name', ''), u.email, 'Salesperson'), s.stage, s.stage_changed_at
  FROM mk_expo_leads e
  JOIN sp_leads s ON s.id = e.sales_lead_id
  LEFT JOIN auth.users u ON u.id = s.owner_id
 WHERE mk_expo_lead_ok(e.owner_id);
$$;
