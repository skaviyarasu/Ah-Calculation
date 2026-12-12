-- KAN-121: a Service Technician sees only My work and only the job cards they work on.
-- Until now the role had the advisors' view_job_cards, which opened every Service page and let
-- the database return every job card (customer name and phone, quotes, charges) to technicians.

-- 1. Technicians no longer have the advisors' permission; they keep record_own_work.
DELETE FROM role_permissions
 WHERE role = 'service_technician' AND permission = 'view_job_cards' AND resource = 'vehicle_service';

-- 2. Is this a job card the signed-in technician works on (inspection, a problem, or logged time)?
CREATE FUNCTION "vs_job_card_is_mine" ("p_job_card" uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
  WITH me AS (SELECT vs_my_technician_id() AS id)
  SELECT COALESCE((
    SELECT EXISTS (SELECT 1 FROM vs_job_cards c WHERE c.id = p_job_card AND c.inspection_technician_id = me.id)
        OR EXISTS (SELECT 1 FROM vs_job_card_problems p WHERE p.job_card_id = p_job_card AND (p.technician_id = me.id OR p.analysis_technician_id = me.id))
        OR EXISTS (SELECT 1 FROM vs_job_card_stage_logs s WHERE s.job_card_id = p_job_card AND s.technician_id = me.id)
      FROM me WHERE me.id IS NOT NULL), false);
$$;
COMMENT ON FUNCTION "vs_job_card_is_mine" IS 'True when the signed-in technician inspects, works on or logged time on this job card (KAN-121).';

-- 3. My work's board: only my open (or completed, not delivered) job cards, without customer details.
--    Same shape as the app's listBoard() items.
CREATE FUNCTION "vs_my_board" () RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT vehicle_service_can('record_own_work') THEN
    RAISE EXCEPTION 'You are not allowed to record work';
  END IF;
  IF vs_my_technician_id() IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'card', (to_jsonb(c) - 'customer_phone' - 'customer_contact_id')
              || jsonb_build_object(
                   'customer_name', '',
                   'customer_phone', NULL,
                   'vehicle', (SELECT to_jsonb(v) FROM vs_vehicles v WHERE v.id = c.vehicle_id),
                   'unit', (SELECT to_jsonb(u) FROM vs_units u WHERE u.id = c.unit_id)),
      'stageLogs', COALESCE((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.started_at) FROM vs_job_card_stage_logs s WHERE s.job_card_id = c.id), '[]'::jsonb),
      'problems', COALESCE((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.sort_order, p.created_at) FROM vs_job_card_problems p WHERE p.job_card_id = c.id), '[]'::jsonb),
      'phaseEntry', (SELECT to_jsonb(l) FROM vs_job_card_phase_log l WHERE l.job_card_id = c.id AND l.left_at IS NULL LIMIT 1),
      'unexplainedDeviations', (SELECT count(*) FROM vs_job_card_deviations d WHERE d.job_card_id = c.id AND d.reason_id IS NULL),
      'openCalls', COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.raised_at) FROM vs_andon_calls a WHERE a.job_card_id = c.id AND a.resolved_at IS NULL), '[]'::jsonb),
      'lastRevisionAt', (SELECT max(r.revised_at) FROM vs_job_card_delivery_revisions r WHERE r.job_card_id = c.id),
      'lastAndonAt', (SELECT max(a.raised_at) FROM vs_andon_calls a WHERE a.job_card_id = c.id),
      'contacts', '[]'::jsonb,
      'wait', (SELECT to_jsonb(w) FROM vs_job_card_waits w WHERE w.job_card_id = c.id AND w.ended_at IS NULL LIMIT 1)
    ) ORDER BY c.received_at)
      FROM vs_job_cards c
     WHERE (c.status = 'open' OR (c.status = 'completed' AND c.delivered_at IS NULL))
       AND vs_job_card_is_mine(c.id)
  ), '[]'::jsonb);
END;
$$;
COMMENT ON FUNCTION "vs_my_board" IS 'My work: the signed-in technician''s open job cards with their stages, problems and andon calls, without customer name or phone (KAN-121).';

-- 4. A technician may raise an andon on their own job card (it used to need view_job_cards).
CREATE OR REPLACE FUNCTION "vs_raise_andon" ("p_job_card" uuid, "p_problem" uuid, "p_reason" uuid, "p_note" text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card_status TEXT;
  call_id UUID;
BEGIN
  IF NOT (vehicle_service_can('view_job_cards') OR (vehicle_service_can('record_own_work') AND vs_job_card_is_mine(p_job_card))) THEN
    RAISE EXCEPTION 'You are not allowed to raise an andon';
  END IF;
  SELECT status INTO card_status FROM vs_job_cards WHERE id = p_job_card;
  IF card_status IS NULL THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF card_status = 'closed' THEN RAISE EXCEPTION 'The job card is closed'; END IF;
  IF p_problem IS NOT NULL AND NOT EXISTS (SELECT 1 FROM vs_job_card_problems WHERE id = p_problem AND job_card_id = p_job_card) THEN
    RAISE EXCEPTION 'The problem is not on this job card';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM vs_deviation_reasons WHERE id = p_reason AND active) THEN
    RAISE EXCEPTION 'Pick a reason';
  END IF;
  INSERT INTO vs_andon_calls (job_card_id, problem_id, reason_id, note)
  VALUES (p_job_card, p_problem, p_reason, NULLIF(btrim(p_note), ''))
  RETURNING id INTO call_id;
  RETURN call_id;
END;
$$;

-- 5. My time: a technician sees only their own labour hours (never amounts without view_technician_cost).
CREATE OR REPLACE FUNCTION "vs_technician_labour" ("p_from" timestamptz, "p_to" timestamptz)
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

-- 6. What My work reads directly: set-up lists (no customer data), and only the technician's own rows.
CREATE POLICY "Service stages readable by technicians" ON "vs_stages" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text));
CREATE POLICY "Service types readable by technicians" ON "vs_service_types" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text));
CREATE POLICY "Problem types readable by technicians" ON "vs_problem_types" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text));
CREATE POLICY "Shop calendars readable by technicians" ON "vs_shop_calendars" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text));
CREATE POLICY "Shop hours readable by technicians" ON "vs_shop_hours" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text));
CREATE POLICY "Shop holidays readable by technicians" ON "vs_shop_holidays" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text));
CREATE POLICY "Deviation reasons readable by technicians" ON "vs_deviation_reasons" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text));
CREATE POLICY "Non-productive reasons readable by technicians" ON "vs_non_productive_reasons" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text));
CREATE POLICY "Own technician readable" ON "vs_technicians" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text) AND (user_id = auth.uid()));
CREATE POLICY "Own technician service types readable" ON "vs_technician_service_types" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text) AND (technician_id = vs_my_technician_id()));
CREATE POLICY "Own skill levels readable" ON "vs_skill_levels" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text) AND (technician_id = vs_my_technician_id()));
CREATE POLICY "Own skill plans readable" ON "vs_skill_plans" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text) AND (technician_id = vs_my_technician_id()));
CREATE POLICY "Own activities readable" ON "vs_technician_activities" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text) AND (technician_id = vs_my_technician_id()));
CREATE POLICY "Own leave readable" ON "vs_technician_leave" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text) AND (technician_id = vs_my_technician_id()));
CREATE POLICY "Own stage logs readable" ON "vs_job_card_stage_logs" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text) AND (technician_id = vs_my_technician_id()));
CREATE POLICY "Checks of own job cards readable" ON "vs_job_card_checks" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text) AND vs_job_card_is_mine(job_card_id));

-- Signed-in users only (Atlas does not track GRANT / REVOKE here).
REVOKE ALL ON FUNCTION vs_job_card_is_mine(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_job_card_is_mine(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION vs_my_board() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_my_board() TO authenticated, service_role;
