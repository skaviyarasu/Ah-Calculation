-- atlas:import ../tables/vs_job_cards.sql
-- atlas:import ../tables/vs_stages.sql

-- create "vs_inspection_stage_of" function
CREATE FUNCTION "vs_inspection_stage_of" ("p_job_card" uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT s.id FROM vs_job_cards jc JOIN vs_stages s ON s.service_type_id = jc.service_type_id AND s.inspection_stage AND s.active WHERE jc.id = p_job_card LIMIT 1 $$;
-- set comment to function: "vs_inspection_stage_of"
COMMENT ON FUNCTION "vs_inspection_stage_of" IS 'The inspection stage of the job card''s service type, or null (KAN-110).';
