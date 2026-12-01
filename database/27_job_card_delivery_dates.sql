-- ============================================
-- Migration: Vehicle service - delivery dates on job cards
-- ============================================
-- Version: 27
-- Purpose:
--   Each job card records:
--     * expected_delivery_at  the delivery promised when the vehicle came in. It can be edited
--                             directly only until the first revision, so the original promise stays.
--     * revised_delivery_at   the latest revised promise. Set only by revise_job_card_delivery(),
--                             which also keeps every revision (date, reason, who, when) in
--                             job_card_delivery_revisions.
--     * delivered_at          when the vehicle was actually handed over. Set only by
--                             record_job_card_delivery(), once the job card is completed.
--   Service advisors (manage_job_cards) do all three; admins too.
--   (Migration 26 called the expected date "promised_at"; it is renamed here.)
--
-- Instructions: Supabase Dashboard -> SQL Editor -> New query -> paste -> Run.
-- Safe to run more than once. Requires migration 26.
-- ============================================

-- 1. Columns ------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'job_cards' AND column_name = 'promised_at')
     AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'job_cards' AND column_name = 'expected_delivery_at') THEN
    ALTER TABLE job_cards RENAME COLUMN promised_at TO expected_delivery_at;
  END IF;
END $$;

ALTER TABLE job_cards
  ADD COLUMN IF NOT EXISTS expected_delivery_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS revised_delivery_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS delivered_by UUID REFERENCES auth.users(id);

-- 2. Revision history --------------------------------------------------------------
CREATE TABLE IF NOT EXISTS job_card_delivery_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_card_id UUID NOT NULL REFERENCES job_cards(id) ON DELETE CASCADE,
  previous_delivery_at TIMESTAMPTZ,          -- the promise before this revision
  revised_delivery_at TIMESTAMPTZ NOT NULL,
  reason TEXT NOT NULL,
  revised_by UUID NOT NULL REFERENCES auth.users(id) DEFAULT auth.uid(),
  revised_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);
CREATE INDEX IF NOT EXISTS job_card_delivery_revisions_card_idx ON job_card_delivery_revisions (job_card_id, revised_at);

ALTER TABLE job_card_delivery_revisions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Delivery revisions readable" ON job_card_delivery_revisions;
CREATE POLICY "Delivery revisions readable" ON job_card_delivery_revisions
  FOR SELECT USING (vehicle_service_can('view_job_cards'));
-- No write policies: written only by revise_job_card_delivery(), never changed or deleted.

COMMENT ON TABLE job_card_delivery_revisions IS 'Every revision of a job card''s expected delivery, with the reason. Written by revise_job_card_delivery().';

-- 3. Direct updates: the new dates are set only through the RPCs ----------------------
CREATE OR REPLACE FUNCTION job_cards_before_update()
RETURNS TRIGGER AS $$
BEGIN
  IF current_setting('vehicle_service.status_change', TRUE) IS DISTINCT FROM 'on' THEN
    IF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.completed_at IS DISTINCT FROM OLD.completed_at OR NEW.completed_by IS DISTINCT FROM OLD.completed_by
       OR NEW.closed_at IS DISTINCT FROM OLD.closed_at OR NEW.closed_by IS DISTINCT FROM OLD.closed_by
       OR NEW.job_card_no IS DISTINCT FROM OLD.job_card_no OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
      RAISE EXCEPTION 'Use complete / close / reopen to change the status of a job card';
    END IF;
    IF NEW.revised_delivery_at IS DISTINCT FROM OLD.revised_delivery_at THEN
      RAISE EXCEPTION 'Use "Revise delivery date" to change the revised delivery date';
    END IF;
    IF NEW.delivered_at IS DISTINCT FROM OLD.delivered_at OR NEW.delivered_by IS DISTINCT FROM OLD.delivered_by THEN
      RAISE EXCEPTION 'Use "Record delivery" to set when the vehicle was delivered';
    END IF;
    IF NEW.expected_delivery_at IS DISTINCT FROM OLD.expected_delivery_at
       AND EXISTS (SELECT 1 FROM job_card_delivery_revisions r WHERE r.job_card_id = OLD.id) THEN
      RAISE EXCEPTION 'The expected delivery date has been revised; use "Revise delivery date" instead';
    END IF;
  END IF;
  NEW.vehicle_reg_no := upper(trim(NEW.vehicle_reg_no));
  NEW.updated_at := timezone('utc', now());
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 4. Revise the expected delivery ----------------------------------------------------
-- Allowed until the vehicle is delivered (open or completed cards; not closed).
CREATE OR REPLACE FUNCTION revise_job_card_delivery(p_job_card UUID, p_revised_at TIMESTAMPTZ, p_reason TEXT)
RETURNS VOID AS $$
DECLARE
  card job_cards%ROWTYPE;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to revise delivery dates';
  END IF;
  IF p_revised_at IS NULL THEN RAISE EXCEPTION 'Enter the revised delivery date'; END IF;
  IF p_reason IS NULL OR trim(p_reason) = '' THEN RAISE EXCEPTION 'Enter the reason for the revision'; END IF;
  SELECT * INTO card FROM job_cards WHERE id = p_job_card FOR UPDATE;
  IF card.id IS NULL THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF card.delivered_at IS NOT NULL THEN RAISE EXCEPTION 'The vehicle has already been delivered'; END IF;
  IF card.status = 'closed' THEN RAISE EXCEPTION 'The job card is closed'; END IF;
  IF card.expected_delivery_at IS NULL THEN
    RAISE EXCEPTION 'Set the expected delivery date first (edit the job card details)';
  END IF;
  IF p_revised_at = COALESCE(card.revised_delivery_at, card.expected_delivery_at) THEN
    RAISE EXCEPTION 'The revised date is the same as the current one';
  END IF;

  INSERT INTO job_card_delivery_revisions (job_card_id, previous_delivery_at, revised_delivery_at, reason, revised_by)
  VALUES (card.id, COALESCE(card.revised_delivery_at, card.expected_delivery_at), p_revised_at, trim(p_reason), auth.uid());

  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE job_cards SET revised_delivery_at = p_revised_at WHERE id = card.id;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 5. Record (or correct) the actual delivery -----------------------------------------
-- Once the service work is completed; also on closed cards (Accounts may close before
-- the customer collects). p_delivered_at NULL clears a delivery recorded by mistake.
CREATE OR REPLACE FUNCTION record_job_card_delivery(p_job_card UUID, p_delivered_at TIMESTAMPTZ)
RETURNS VOID AS $$
DECLARE
  card job_cards%ROWTYPE;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to record deliveries';
  END IF;
  SELECT * INTO card FROM job_cards WHERE id = p_job_card FOR UPDATE;
  IF card.id IS NULL THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF card.status = 'open' THEN RAISE EXCEPTION 'Mark the job card completed before recording the delivery'; END IF;
  IF p_delivered_at IS NOT NULL AND p_delivered_at < card.received_at THEN
    RAISE EXCEPTION 'The delivery cannot be before the vehicle was received';
  END IF;
  IF p_delivered_at IS NOT NULL AND p_delivered_at > timezone('utc', now()) + INTERVAL '5 minutes' THEN
    RAISE EXCEPTION 'The delivery cannot be in the future';
  END IF;

  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE job_cards
     SET delivered_at = p_delivered_at,
         delivered_by = CASE WHEN p_delivered_at IS NULL THEN NULL ELSE auth.uid() END
   WHERE id = card.id;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION revise_job_card_delivery(UUID, TIMESTAMPTZ, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION record_job_card_delivery(UUID, TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION revise_job_card_delivery(UUID, TIMESTAMPTZ, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION record_job_card_delivery(UUID, TIMESTAMPTZ) TO authenticated;

CREATE INDEX IF NOT EXISTS job_cards_delivery_idx ON job_cards (delivered_at, expected_delivery_at);

SELECT 'job card delivery dates ready' AS status;
