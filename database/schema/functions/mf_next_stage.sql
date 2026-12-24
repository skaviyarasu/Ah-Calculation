-- atlas:import ../tables/mf_stages.sql

-- create "mf_next_stage" function
CREATE FUNCTION "mf_next_stage" ("p_stage" uuid) RETURNS uuid LANGUAGE sql STABLE SET "search_path" = public AS $$ SELECT n.id FROM mf_stages s JOIN mf_stages n ON n.on_line AND n.seq > s.seq WHERE s.id = p_stage AND s.on_line ORDER BY n.seq LIMIT 1; $$;
-- set comment to function: "mf_next_stage"
COMMENT ON FUNCTION "mf_next_stage" IS 'KAN-231: the next line stage after a stage; null after the last stage (packing) or for dismantling.';
