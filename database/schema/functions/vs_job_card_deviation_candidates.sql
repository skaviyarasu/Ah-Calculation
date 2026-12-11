-- atlas:import vs_working_minutes.sql
-- atlas:import ../tables/vs_job_card_phase_log.sql
-- atlas:import ../tables/vs_job_card_problems.sql
-- atlas:import ../tables/vs_job_card_stage_logs.sql
-- atlas:import ../tables/vs_job_cards.sql
-- atlas:import ../tables/vs_phase_limits.sql
-- atlas:import ../tables/vs_service_types.sql
-- atlas:import ../tables/vs_stages.sql

-- create "vs_job_card_deviation_candidates" function
CREATE FUNCTION "vs_job_card_deviation_candidates" ("p_job_card" uuid) RETURNS TABLE ("kind" text, "stage_id" uuid, "problem_id" uuid, "phase" text, "planned_minutes" numeric, "actual_minutes" numeric) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
WITH card AS (
    SELECT jc.id, jc.service_type_id, jc.branch_id, jc.received_at, jc.delivered_at,
           COALESCE(jc.revised_delivery_at, jc.firm_delivery_at, jc.expected_delivery_at) AS promise,
           1 + st.deviation_tolerance_pct / 100.0 AS factor
      FROM vs_job_cards jc JOIN vs_service_types st ON st.id = jc.service_type_id
     WHERE jc.id = p_job_card
  ),
  stage_time AS (
    SELECT l.stage_id, l.problem_id, sum(l.minutes) AS actual
      FROM vs_job_card_stage_logs l
     WHERE l.job_card_id = p_job_card AND l.ended_at IS NOT NULL
     GROUP BY l.stage_id, l.problem_id
  ),
  problem_time AS (
    SELECT l.problem_id, sum(l.minutes) AS actual
      FROM vs_job_card_stage_logs l
     WHERE l.job_card_id = p_job_card AND l.ended_at IS NOT NULL AND l.problem_id IS NOT NULL
     GROUP BY l.problem_id
  ),
  phase_time AS (
    SELECT pl.phase, sum(vs_working_minutes(card.branch_id, pl.entered_at, pl.left_at)) AS actual
      FROM vs_job_card_phase_log pl CROSS JOIN card
     WHERE pl.job_card_id = p_job_card AND pl.left_at IS NOT NULL
     GROUP BY pl.phase
  )
  SELECT 'stage'::text, s.id, t.problem_id, NULL::text, s.standard_minutes, round(t.actual, 1)
    FROM stage_time t JOIN vs_stages s ON s.id = t.stage_id CROSS JOIN card
   WHERE s.standard_minutes IS NOT NULL AND t.actual > s.standard_minutes * card.factor
  UNION ALL
  SELECT 'problem'::text, NULL::uuid, p.id, NULL::text, round(p.estimated_hours * 60, 1), round(t.actual, 1)
    FROM problem_time t JOIN vs_job_card_problems p ON p.id = t.problem_id CROSS JOIN card
   WHERE p.estimated_hours IS NOT NULL AND t.actual > p.estimated_hours * 60 * card.factor
  UNION ALL
  SELECT 'phase'::text, NULL::uuid, NULL::uuid, t.phase, round(lim.limit_hours * 60, 1), round(t.actual, 1)
    FROM phase_time t CROSS JOIN card
    JOIN vs_phase_limits lim ON lim.service_type_id = card.service_type_id AND lim.phase = t.phase
   WHERE t.actual > lim.limit_hours * 60 * card.factor
  UNION ALL
  SELECT 'delivery'::text, NULL::uuid, NULL::uuid, NULL::text,
         round(EXTRACT(epoch FROM (card.promise - card.received_at)) / 60, 1),
         round(EXTRACT(epoch FROM (card.delivered_at - card.received_at)) / 60, 1)
    FROM card
   WHERE card.delivered_at IS NOT NULL AND card.promise IS NOT NULL AND card.delivered_at > card.promise;
$$;
