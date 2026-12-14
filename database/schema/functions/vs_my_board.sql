-- atlas:import vehicle_service_can.sql
-- atlas:import vs_job_card_is_mine.sql
-- atlas:import vs_my_technician_id.sql
-- atlas:import ../tables/vs_andon_calls.sql
-- atlas:import ../tables/vs_job_card_delivery_revisions.sql
-- atlas:import ../tables/vs_job_card_deviations.sql
-- atlas:import ../tables/vs_job_card_phase_log.sql
-- atlas:import ../tables/vs_job_card_problems.sql
-- atlas:import ../tables/vs_job_card_stage_logs.sql
-- atlas:import ../tables/vs_job_card_waits.sql
-- atlas:import ../tables/vs_job_cards.sql
-- atlas:import ../tables/vs_units.sql
-- atlas:import ../tables/vs_vehicles.sql
-- atlas:import ../tables/vs_job_card_carry_items.sql

-- create "vs_my_board" function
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
      'wait', (SELECT to_jsonb(w) FROM vs_job_card_waits w WHERE w.job_card_id = c.id AND w.ended_at IS NULL LIMIT 1),
      'carryItems', COALESCE((SELECT jsonb_agg(to_jsonb(ci) ORDER BY ci.created_at) FROM vs_job_card_carry_items ci WHERE ci.job_card_id = c.id), '[]'::jsonb)
    ) ORDER BY c.received_at)
      FROM vs_job_cards c
     WHERE (c.status = 'open' OR (c.status = 'completed' AND c.delivered_at IS NULL))
       AND vs_job_card_is_mine(c.id)
  ), '[]'::jsonb);
END;
$$;
-- set comment to function: "vs_my_board"
COMMENT ON FUNCTION "vs_my_board" IS 'My work: the signed-in technician''s open job cards with their stages, problems, andon calls and field carry list, without customer name or phone; a field card keeps its site address and site contact (KAN-121, KAN-127).';
