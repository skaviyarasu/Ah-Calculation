-- atlas:import vs_my_technician_id.sql
-- atlas:import ../tables/vs_job_cards.sql
-- atlas:import ../tables/vs_job_card_problems.sql
-- atlas:import ../tables/vs_job_card_stage_logs.sql

-- create "vs_job_card_is_mine" function
CREATE FUNCTION "vs_job_card_is_mine" ("p_job_card" uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
  WITH me AS (SELECT vs_my_technician_id() AS id)
  SELECT COALESCE((
    SELECT EXISTS (SELECT 1 FROM vs_job_cards c WHERE c.id = p_job_card AND c.inspection_technician_id = me.id)
        OR EXISTS (SELECT 1 FROM vs_job_card_problems p WHERE p.job_card_id = p_job_card AND (p.technician_id = me.id OR p.analysis_technician_id = me.id))
        OR EXISTS (SELECT 1 FROM vs_job_card_stage_logs s WHERE s.job_card_id = p_job_card AND s.technician_id = me.id)
      FROM me WHERE me.id IS NOT NULL), false);
$$;
-- set comment to function: "vs_job_card_is_mine"
COMMENT ON FUNCTION "vs_job_card_is_mine" IS 'True when the signed-in technician inspects, works on or logged time on this job card (KAN-121).';
