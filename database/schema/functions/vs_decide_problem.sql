-- atlas:import vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_problems.sql
-- atlas:import ../tables/vs_job_card_quotations.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create "vs_decide_problem" function
CREATE FUNCTION "vs_decide_problem" ("p_problem" uuid, "p_decision" text, "p_via" text, "p_note" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  quote vs_job_card_quotations%ROWTYPE;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to record the customer''s decision';
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('pending', 'approved', 'declined') THEN
    RAISE EXCEPTION 'The decision must be approved, declined or pending';
  END IF;
  SELECT jc.* INTO card FROM vs_job_cards jc JOIN vs_job_card_problems p ON p.job_card_id = jc.id WHERE p.id = p_problem FOR UPDATE OF jc;
  IF card.id IS NULL THEN RAISE EXCEPTION 'Problem not found'; END IF;
  IF card.status <> 'open' THEN RAISE EXCEPTION 'The job card is not open'; END IF;
  IF card.phase = 'inspection' THEN RAISE EXCEPTION 'Issue a quotation before recording the customer''s decision'; END IF;
  IF p_decision <> 'pending' AND (p_via IS NULL OR p_via NOT IN ('phone', 'whatsapp', 'sms', 'email', 'in_person')) THEN
    RAISE EXCEPTION 'Say how the customer gave the decision';
  END IF;
  IF p_decision = 'approved' AND EXISTS (SELECT 1 FROM vs_job_card_problems WHERE id = p_problem AND needs_analysis AND analysis_done_at IS NULL) THEN
    RAISE EXCEPTION 'Finish the analysis of this problem before it is approved';
  END IF;

  SELECT * INTO quote FROM vs_job_card_quotations WHERE job_card_id = card.id ORDER BY version DESC LIMIT 1;
  IF card.phase = 'quotation' THEN
    IF quote.id IS NULL THEN RAISE EXCEPTION 'Issue a quotation before recording the customer''s decision'; END IF;
    IF NOT quote.problems @> jsonb_build_array(jsonb_build_object('id', p_problem)) THEN
      RAISE EXCEPTION 'This problem is not on the latest quotation; issue a new version first';
    END IF;
  END IF;

  PERFORM set_config('vehicle_service.approval', 'on', TRUE);
  IF p_decision = 'pending' THEN
    UPDATE vs_job_card_problems SET approval = 'pending', approval_via = NULL, approval_note = NULL, approval_at = NULL, approval_by = NULL, approval_quotation_id = NULL
     WHERE id = p_problem;
  ELSE
    UPDATE vs_job_card_problems SET approval = p_decision, approval_via = p_via, approval_note = NULLIF(btrim(p_note), ''),
           approval_at = timezone('utc', now()), approval_by = auth.uid(), approval_quotation_id = quote.id
     WHERE id = p_problem;
  END IF;
  PERFORM set_config('vehicle_service.approval', 'off', TRUE);
END;
$$;
