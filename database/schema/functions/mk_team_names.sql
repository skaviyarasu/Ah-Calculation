-- atlas:import mk_can.sql
-- atlas:import ../tables/mk_expo_leads.sql

-- create "mk_team_names" function
CREATE FUNCTION "mk_team_names" () RETURNS TABLE ("user_id" uuid, "name" text) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT u.id, COALESCE(NULLIF(u.raw_user_meta_data->>'full_name', ''), u.email, u.id::text)
  FROM auth.users u
 WHERE mk_can('admin_marketing') AND EXISTS (SELECT 1 FROM mk_expo_leads l WHERE l.owner_id = u.id)
 ORDER BY 2;
$$;
