-- atlas:import vs_working_minutes.sql
-- atlas:import ../tables/vs_job_card_labour.sql
-- atlas:import ../tables/vs_job_card_phase_log.sql
-- atlas:import ../tables/vs_job_card_problems.sql
-- atlas:import ../tables/vs_job_card_quotations.sql
-- atlas:import ../tables/vs_job_card_spares.sql
-- atlas:import ../tables/vs_job_card_stage_logs.sql
-- atlas:import ../tables/vs_job_cards.sql
-- atlas:import ../tables/vs_phase_limits.sql
-- atlas:import ../tables/vs_service_types.sql
-- atlas:import ../tables/vs_stages.sql

-- create "vs_job_card_deviation_candidates" function
CREATE FUNCTION "vs_job_card_deviation_candidates" ("p_job_card" uuid) RETURNS TABLE ("kind" text, "stage_id" uuid, "problem_id" uuid, "phase" text, "planned_minutes" numeric, "actual_minutes" numeric, "planned_amount" numeric, "actual_amount" numeric) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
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
  ),
  quoted AS (
    -- Quoted total incl. GST per approved problem that was on the quotation it was approved on.
    SELECT p.id AS problem_id,
           COALESCE((SELECT sum((l->>'amount')::numeric + (l->>'gst_amount')::numeric)
                       FROM jsonb_array_elements(q.lines) l WHERE l->>'problem_id' = p.id::text), 0) AS amount
      FROM vs_job_card_problems p JOIN vs_job_card_quotations q ON q.id = p.approval_quotation_id
     WHERE p.job_card_id = p_job_card AND p.approval = 'approved'
       AND q.problems @> jsonb_build_array(jsonb_build_object('id', p.id))
  ),
  charged AS (
    SELECT c.problem_id, sum(c.amount) AS amount FROM (
      -- KAN-123: spares the technician fitted from the price list are covered by the spares limit, not the quote.
      SELECT s.problem_id, round(s.amount * (1 + s.gst_pct / 100), 2) AS amount FROM vs_job_card_spares s WHERE s.job_card_id = p_job_card AND s.price_list_id IS NULL
      UNION ALL
      SELECT b.problem_id, round(b.amount * (1 + b.gst_pct / 100), 2) FROM vs_job_card_labour b WHERE b.job_card_id = p_job_card
    ) c GROUP BY c.problem_id
  )
  SELECT 'stage'::text, s.id, t.problem_id, NULL::text, s.standard_minutes, round(t.actual, 1), NULL::numeric, NULL::numeric
    FROM stage_time t JOIN vs_stages s ON s.id = t.stage_id CROSS JOIN card
   WHERE s.standard_minutes IS NOT NULL AND t.actual > s.standard_minutes * card.factor
  UNION ALL
  SELECT 'problem'::text, NULL::uuid, p.id, NULL::text, round(p.estimated_hours * 60, 1), round(t.actual, 1), NULL::numeric, NULL::numeric
    FROM problem_time t JOIN vs_job_card_problems p ON p.id = t.problem_id CROSS JOIN card
   WHERE p.estimated_hours IS NOT NULL AND t.actual > p.estimated_hours * 60 * card.factor
  UNION ALL
  SELECT 'phase'::text, NULL::uuid, NULL::uuid, t.phase, round(lim.limit_hours * 60, 1), round(t.actual, 1), NULL::numeric, NULL::numeric
    FROM phase_time t CROSS JOIN card
    JOIN vs_phase_limits lim ON lim.service_type_id = card.service_type_id AND lim.phase = t.phase
   WHERE t.actual > lim.limit_hours * 60 * card.factor
  UNION ALL
  SELECT 'delivery'::text, NULL::uuid, NULL::uuid, NULL::text,
         round(EXTRACT(epoch FROM (card.promise - card.received_at)) / 60, 1),
         round(EXTRACT(epoch FROM (card.delivered_at - card.received_at)) / 60, 1), NULL::numeric, NULL::numeric
    FROM card
   WHERE card.delivered_at IS NOT NULL AND card.promise IS NOT NULL AND card.delivered_at > card.promise
  UNION ALL
  SELECT 'analysis'::text, NULL::uuid, p.id, NULL::text, round(p.analysis_hours * 60, 1),
         round(vs_working_minutes(card.branch_id, p.analysis_started_at, p.analysis_done_at), 1), NULL::numeric, NULL::numeric
    FROM vs_job_card_problems p CROSS JOIN card
   WHERE p.job_card_id = p_job_card AND p.analysis_hours IS NOT NULL AND p.analysis_done_at IS NOT NULL
     AND vs_working_minutes(card.branch_id, p.analysis_started_at, p.analysis_done_at) > p.analysis_hours * 60 * card.factor
  UNION ALL
  SELECT 'quote'::text, NULL::uuid, q.problem_id, NULL::text, 0::numeric, 0::numeric, round(q.amount, 2), round(c.amount, 2)
    FROM quoted q JOIN charged c ON c.problem_id = q.problem_id CROSS JOIN card
   WHERE c.amount > round(q.amount * card.factor, 2);
$$;
