-- atlas:import vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_problems.sql
-- atlas:import ../tables/vs_job_cards.sql
-- atlas:import ../tables/vs_problem_types.sql

-- create "vs_rework_candidates" function
CREATE FUNCTION "vs_rework_candidates" ("p_job_card" uuid) RETURNS TABLE ("problem_id" uuid, "description" text, "problem_type" text, "job_card_id" uuid, "job_card_no" text, "delivered_at" timestamptz, "completed_at" timestamptz) LANGUAGE plpgsql STABLE SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  -- KAN-115: approved problems of earlier completed or closed job cards of the same vehicle or unit.
  IF NOT vehicle_service_can('view_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to see job cards';
  END IF;
  RETURN QUERY
  SELECT p.id, p.description, t.name, e.id, e.job_card_no, e.delivered_at, e.completed_at
    FROM vs_job_cards c
    JOIN vs_job_cards e ON e.id <> c.id AND e.status IN ('completed', 'closed')
         AND ((c.vehicle_id IS NOT NULL AND e.vehicle_id = c.vehicle_id) OR (c.unit_id IS NOT NULL AND e.unit_id = c.unit_id))
    JOIN vs_job_card_problems p ON p.job_card_id = e.id AND p.approval = 'approved'
    LEFT JOIN vs_problem_types t ON t.id = p.problem_type_id
   WHERE c.id = p_job_card
   ORDER BY COALESCE(e.delivered_at, e.completed_at) DESC NULLS LAST, p.sort_order, p.created_at
   LIMIT 50;
END;
$$;
