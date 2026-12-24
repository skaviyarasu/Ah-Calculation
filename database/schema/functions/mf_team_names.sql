-- atlas:import mf_can.sql
-- atlas:import ../tables/mf_stage_logs.sql

-- create "mf_team_names" function
CREATE FUNCTION "mf_team_names" () RETURNS TABLE ("user_id" uuid, "name" text) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT u.id, COALESCE(NULLIF(u.raw_user_meta_data->>'full_name', ''), u.email, u.id::text)
  FROM auth.users u
 WHERE mf_can('record_production') AND EXISTS (SELECT 1 FROM mf_stage_logs l WHERE l.started_by = u.id OR l.ended_by = u.id)
 ORDER BY 2;
$$;
-- set comment to function: "mf_team_names"
COMMENT ON FUNCTION "mf_team_names" IS 'KAN-231: names of the people who started or finished stages, for the production team.';
