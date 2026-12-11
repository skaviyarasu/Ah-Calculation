-- atlas:import vs_job_card_deviation_candidates.sql
-- atlas:import ../tables/vs_job_card_deviations.sql

-- create "vs_refresh_job_card_deviations" function
CREATE FUNCTION "vs_refresh_job_card_deviations" ("p_job_card" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  INSERT INTO vs_job_card_deviations (job_card_id, kind, stage_id, problem_id, phase, planned_minutes, actual_minutes, planned_amount, actual_amount)
  SELECT p_job_card, c.kind, c.stage_id, c.problem_id, c.phase, c.planned_minutes, c.actual_minutes, c.planned_amount, c.actual_amount
    FROM vs_job_card_deviation_candidates(p_job_card) c
  ON CONFLICT (job_card_id, kind, stage_id, problem_id, phase)
  DO UPDATE SET planned_minutes = EXCLUDED.planned_minutes, actual_minutes = EXCLUDED.actual_minutes,
                planned_amount = EXCLUDED.planned_amount, actual_amount = EXCLUDED.actual_amount;

  DELETE FROM vs_job_card_deviations d
   WHERE d.job_card_id = p_job_card
     AND NOT EXISTS (
       SELECT 1 FROM vs_job_card_deviation_candidates(p_job_card) c
        WHERE c.kind = d.kind AND c.stage_id IS NOT DISTINCT FROM d.stage_id
          AND c.problem_id IS NOT DISTINCT FROM d.problem_id AND c.phase IS NOT DISTINCT FROM d.phase);
END;
$$;
