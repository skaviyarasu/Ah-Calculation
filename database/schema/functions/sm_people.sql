-- atlas:import sm_can.sql
-- atlas:import ../tables/sm_blocks.sql

-- create "sm_people" function
CREATE FUNCTION "sm_people" () RETURNS TABLE ("user_id" uuid, "name" text) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT u.id, COALESCE(NULLIF(u.raw_user_meta_data->>'full_name', ''), u.email, u.id::text)
  FROM auth.users u
 WHERE (sm_can('lead') OR mf_can('view_production')) AND EXISTS (SELECT 1 FROM sm_blocks b WHERE b.blocked_by = u.id)
 ORDER BY 2;
$$;
-- set comment to function: "sm_people"
COMMENT ON FUNCTION "sm_people" IS 'Supermarket: names of the salespeople who blocked stock, for the sales admin and production.';
