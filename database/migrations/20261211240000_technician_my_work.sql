-- KAN-106: technicians work from a phone ("My work").
-- A technician is linked to a login; the Service Technician role can see job cards and record
-- its own work only: start/finish stages and mark fixed the problems assigned to that technician.
ALTER TABLE "vs_technicians" ADD COLUMN "user_id" uuid NULL, ADD CONSTRAINT "vs_technicians_user_id_key" UNIQUE ("user_id"), ADD CONSTRAINT "vs_technicians_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL;
COMMENT ON COLUMN "vs_technicians"."user_id" IS 'The login of this technician, for the My work screen (KAN-106).';
-- Which stages a technician runs on a problem (the others are the advisor's: received, approval, delivery).
ALTER TABLE "vs_stages" ADD COLUMN "technician_stage" boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN "vs_stages"."technician_stage" IS 'A stage the technician runs on a problem (shown on My work, KAN-106).';
UPDATE vs_stages SET technician_stage = true
 WHERE name IN ('Diagnosis', 'Repair', 'Testing/QC', 'Testing', 'Inspection & capacity test', 'Cell replacement / repair', 'Balancing & charging', 'Testing / QC');
CREATE FUNCTION "vs_my_technician_id" () RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT id FROM vs_technicians WHERE user_id = auth.uid() AND active $$;
COMMENT ON FUNCTION "vs_my_technician_id" IS 'The active technician linked to the signed-in login, or null (KAN-106).';
CREATE FUNCTION "vs_start_my_stage" ("p_problem" uuid, "p_stage" uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  me uuid := vs_my_technician_id();
  prob record;
  log_id uuid;
BEGIN
  IF NOT (vehicle_service_can('record_own_work') OR vehicle_service_can('manage_job_cards')) THEN
    RAISE EXCEPTION 'You are not allowed to record work';
  END IF;
  IF me IS NULL THEN
    RAISE EXCEPTION 'Your login is not linked to a technician yet; ask the admin to link it in Service set-up';
  END IF;
  SELECT p.job_card_id, p.technician_id, p.status, jc.status AS card_status INTO prob
    FROM vs_job_card_problems p JOIN vs_job_cards jc ON jc.id = p.job_card_id
   WHERE p.id = p_problem;
  IF NOT FOUND THEN RAISE EXCEPTION 'Problem not found'; END IF;
  IF prob.technician_id IS DISTINCT FROM me THEN RAISE EXCEPTION 'This problem is not assigned to you'; END IF;
  IF prob.status <> 'open' THEN RAISE EXCEPTION 'This problem is already finished'; END IF;
  IF prob.card_status <> 'open' THEN RAISE EXCEPTION 'The job card is not open'; END IF;
  -- The stage-log triggers still check approval, the service type, one running stage per technician and the phase.
  INSERT INTO vs_job_card_stage_logs (job_card_id, stage_id, problem_id, technician_id)
  VALUES (prob.job_card_id, p_stage, p_problem, me)
  RETURNING id INTO log_id;
  RETURN log_id;
END;
$$;
COMMENT ON FUNCTION "vs_start_my_stage" IS 'A technician starts a stage on a problem assigned to them (KAN-106 My work).';
CREATE FUNCTION "vs_finish_my_stage" ("p_log" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  me uuid := vs_my_technician_id();
  log_row record;
BEGIN
  IF NOT (vehicle_service_can('record_own_work') OR vehicle_service_can('manage_job_cards')) THEN
    RAISE EXCEPTION 'You are not allowed to record work';
  END IF;
  SELECT l.technician_id, l.ended_at, jc.status AS card_status INTO log_row
    FROM vs_job_card_stage_logs l JOIN vs_job_cards jc ON jc.id = l.job_card_id
   WHERE l.id = p_log;
  IF NOT FOUND THEN RAISE EXCEPTION 'Stage not found'; END IF;
  IF me IS NULL OR log_row.technician_id IS DISTINCT FROM me THEN RAISE EXCEPTION 'This stage is not yours'; END IF;
  IF log_row.ended_at IS NOT NULL THEN RAISE EXCEPTION 'This stage is already finished'; END IF;
  IF log_row.card_status <> 'open' THEN RAISE EXCEPTION 'The job card is not open'; END IF;
  UPDATE vs_job_card_stage_logs SET ended_at = GREATEST(now(), started_at) WHERE id = p_log;
END;
$$;
COMMENT ON FUNCTION "vs_finish_my_stage" IS 'A technician finishes their own running stage (KAN-106 My work).';
CREATE FUNCTION "vs_set_my_problem_status" ("p_problem" uuid, "p_status" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  me uuid := vs_my_technician_id();
  prob record;
BEGIN
  IF NOT (vehicle_service_can('record_own_work') OR vehicle_service_can('manage_job_cards')) THEN
    RAISE EXCEPTION 'You are not allowed to record work';
  END IF;
  IF p_status NOT IN ('fixed', 'not_fixed') THEN RAISE EXCEPTION 'Mark the problem fixed or not fixed'; END IF;
  SELECT p.technician_id, p.status, jc.status AS card_status INTO prob
    FROM vs_job_card_problems p JOIN vs_job_cards jc ON jc.id = p.job_card_id
   WHERE p.id = p_problem;
  IF NOT FOUND THEN RAISE EXCEPTION 'Problem not found'; END IF;
  IF me IS NULL OR prob.technician_id IS DISTINCT FROM me THEN RAISE EXCEPTION 'This problem is not assigned to you'; END IF;
  IF prob.card_status <> 'open' THEN RAISE EXCEPTION 'The job card is not open'; END IF;
  IF prob.status <> 'open' THEN RAISE EXCEPTION 'This problem is already finished'; END IF;
  IF EXISTS (SELECT 1 FROM vs_job_card_stage_logs WHERE problem_id = p_problem AND ended_at IS NULL) THEN
    RAISE EXCEPTION 'Finish the running stage first';
  END IF;
  UPDATE vs_job_card_problems SET status = p_status WHERE id = p_problem;
END;
$$;
COMMENT ON FUNCTION "vs_set_my_problem_status" IS 'A technician marks a problem assigned to them fixed or not fixed (KAN-106 My work).';

-- Signed-in users only (Atlas does not track GRANT / REVOKE here).
REVOKE ALL ON FUNCTION vs_my_technician_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_my_technician_id() TO authenticated, service_role;
REVOKE ALL ON FUNCTION vs_start_my_stage(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_start_my_stage(uuid, uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION vs_finish_my_stage(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_finish_my_stage(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION vs_set_my_problem_status(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_set_my_problem_status(uuid, text) TO authenticated, service_role;

-- Role: Service Technician (assign it in Admin → users)
INSERT INTO role_catalog (role, label, description)
VALUES ('service_technician', 'Service Technician', 'Works on the problems assigned to them from a phone: starts and finishes stages, marks problems fixed, calls for help.')
ON CONFLICT (role) DO NOTHING;
INSERT INTO role_permissions (role, permission, resource, description) VALUES
  ('service_technician', 'view_job_cards',  'vehicle_service', 'View vehicle service job cards'),
  ('service_technician', 'record_own_work', 'vehicle_service', 'Start and finish stages and mark fixed the problems assigned to them'),
  ('admin',              'record_own_work', 'vehicle_service', 'Start and finish stages and mark fixed the problems assigned to them')
ON CONFLICT (role, permission, resource) DO NOTHING;
