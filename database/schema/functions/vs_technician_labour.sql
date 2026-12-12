-- atlas:import vs_my_technician_id.sql
-- atlas:import vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_labour.sql
-- atlas:import ../tables/vs_job_cards.sql
-- atlas:import ../tables/vs_job_card_stage_logs.sql
-- atlas:import ../tables/vs_job_card_problems.sql

-- create "vs_technician_labour" function
CREATE FUNCTION "vs_technician_labour" ("p_from" timestamptz, "p_to" timestamptz)
RETURNS TABLE ("technician_id" uuid, "worked_at" timestamptz, "hours" numeric, "amount" numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  money boolean := vehicle_service_can('view_technician_cost');
  mine_only boolean := NOT vehicle_service_can('view_job_cards');
  me uuid := vs_my_technician_id();
BEGIN
  IF mine_only AND NOT vehicle_service_can('record_own_work') THEN
    RAISE EXCEPTION 'You are not allowed to see technician time';
  END IF;
  RETURN QUERY
  WITH lines AS (
    SELECT l.problem_id, COALESCE(l.hours, 0)::numeric AS hrs, l.amount AS amt, jc.delivered_at
      FROM vs_job_card_labour l JOIN vs_job_cards jc ON jc.id = l.job_card_id
     WHERE jc.delivered_at IS NOT NULL AND jc.delivered_at >= p_from AND jc.received_at < p_to
  ), logs AS (
    SELECT s.problem_id, s.technician_id AS tech, s.started_at,
           EXTRACT(EPOCH FROM (s.ended_at - s.started_at))::numeric AS secs
      FROM vs_job_card_stage_logs s
     WHERE s.problem_id IN (SELECT problem_id FROM lines)
       AND s.technician_id IS NOT NULL AND s.ended_at IS NOT NULL AND s.ended_at > s.started_at
  ), totals AS (
    SELECT problem_id, SUM(secs) AS total FROM logs GROUP BY problem_id
  ), shares AS (
    SELECT g.tech, g.started_at AS at, li.hrs * g.secs / t.total AS hrs, li.amt * g.secs / t.total AS amt
      FROM lines li JOIN logs g ON g.problem_id = li.problem_id JOIN totals t ON t.problem_id = li.problem_id
    UNION ALL
    SELECT p.technician_id, li.delivered_at, li.hrs, li.amt
      FROM lines li JOIN vs_job_card_problems p ON p.id = li.problem_id
     WHERE NOT EXISTS (SELECT 1 FROM totals t WHERE t.problem_id = li.problem_id)
  )
  SELECT s.tech, s.at, ROUND(s.hrs, 2), CASE WHEN money THEN ROUND(s.amt, 2) END
    FROM shares s
   WHERE s.at >= p_from AND s.at < p_to
     AND (NOT mine_only OR (me IS NOT NULL AND s.tech = me));
END;
$$;
-- set comment to function: "vs_technician_labour"
COMMENT ON FUNCTION "vs_technician_labour" IS 'Labour billed on delivered job cards, shared to technicians by logged time and dated by the work, from p_from to before p_to (KAN-111). Amounts are null without view_technician_cost.';
