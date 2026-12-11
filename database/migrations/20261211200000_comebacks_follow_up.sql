-- KAN-102 (TPS): comebacks and follow-up after delivery.
--
-- 1. Comeback: a problem whose type matches an approved problem on an earlier job card for the
--    same vehicle or unit, delivered within the service type's comeback window, is flagged
--    (comeback_state = 'suggested') and linked to that earlier problem. The advisor confirms it
--    (which starts a problem-solving record linked to both problems) or dismisses it with a reason.
-- 2. Follow-up a set number of days after delivery (per service type), recorded in the customer
--    contact log with an outcome (all well / problem).

ALTER TABLE "vs_service_types"
  ADD COLUMN "comeback_days" integer NOT NULL DEFAULT 30,
  ADD COLUMN "follow_up_days" integer NULL DEFAULT 3,
  ADD CONSTRAINT "vs_service_types_comeback_days_check" CHECK (comeback_days > 0),
  ADD CONSTRAINT "vs_service_types_follow_up_days_check" CHECK ((follow_up_days IS NULL) OR (follow_up_days > 0));
COMMENT ON COLUMN "vs_service_types"."comeback_days" IS 'A repeat problem type on the same vehicle/unit within this many days of delivery is flagged as a possible comeback (KAN-102).';
COMMENT ON COLUMN "vs_service_types"."follow_up_days" IS 'Days after delivery to follow up with the customer; NULL = no follow-up (KAN-102).';

ALTER TABLE "vs_job_card_problems"
  ADD COLUMN "comeback_of_problem_id" uuid NULL,
  ADD COLUMN "comeback_state" text NULL,
  ADD COLUMN "comeback_note" text NULL,
  ADD COLUMN "comeback_decided_at" timestamptz NULL,
  ADD COLUMN "comeback_decided_by" uuid NULL,
  ADD CONSTRAINT "vs_job_card_problems_comeback_of_problem_id_fkey" FOREIGN KEY ("comeback_of_problem_id") REFERENCES "vs_job_card_problems" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  ADD CONSTRAINT "vs_job_card_problems_comeback_decided_by_fkey" FOREIGN KEY ("comeback_decided_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  ADD CONSTRAINT "vs_job_card_problems_comeback_state_check" CHECK ((comeback_state IS NULL) OR (comeback_state = ANY (ARRAY['suggested'::text, 'confirmed'::text, 'dismissed'::text]))),
  ADD CONSTRAINT "vs_job_card_problems_comeback_check" CHECK (
    ((comeback_state IS NULL) = (comeback_of_problem_id IS NULL) OR comeback_state IN ('confirmed', 'dismissed'))
    AND ((comeback_state = 'dismissed') IS NOT TRUE OR ((comeback_note IS NOT NULL) AND (btrim(comeback_note) <> ''::text)))
  );
CREATE INDEX "vs_job_card_problems_comeback_of_idx" ON "vs_job_card_problems" ("comeback_of_problem_id");
CREATE INDEX "vs_job_card_problems_comeback_decided_by_idx" ON "vs_job_card_problems" ("comeback_decided_by");
COMMENT ON COLUMN "vs_job_card_problems"."comeback_state" IS 'KAN-102: suggested (matched, awaiting the advisor), confirmed (a comeback; counts against the earlier problem), dismissed (with a reason).';

-- Matching, and guarding the decision columns (only vs_decide_comeback changes them).
CREATE FUNCTION "vs_job_card_problems_comeback" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  window_days integer;
  match uuid;
BEGIN
  IF current_setting('vehicle_service.comeback', true) = 'on' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.comeback_of_problem_id := NULL; NEW.comeback_state := NULL; NEW.comeback_note := NULL;
    NEW.comeback_decided_at := NULL; NEW.comeback_decided_by := NULL;
  ELSIF NEW.comeback_of_problem_id IS DISTINCT FROM OLD.comeback_of_problem_id OR NEW.comeback_state IS DISTINCT FROM OLD.comeback_state
     OR NEW.comeback_note IS DISTINCT FROM OLD.comeback_note OR NEW.comeback_decided_at IS DISTINCT FROM OLD.comeback_decided_at
     OR NEW.comeback_decided_by IS DISTINCT FROM OLD.comeback_decided_by THEN
    RAISE EXCEPTION 'Confirm or dismiss a comeback with vs_decide_comeback';
  END IF;
  -- Decided comebacks stay as they are; otherwise (re)match on insert or a type change.
  IF NEW.comeback_state IN ('confirmed', 'dismissed') THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.problem_type_id IS NOT DISTINCT FROM OLD.problem_type_id THEN RETURN NEW; END IF;
  match := NULL;
  IF NEW.problem_type_id IS NOT NULL THEN
    SELECT * INTO card FROM vs_job_cards WHERE id = NEW.job_card_id;
    SELECT t.comeback_days INTO window_days FROM vs_service_types t WHERE t.id = card.service_type_id;
    IF card.vehicle_id IS NOT NULL OR card.unit_id IS NOT NULL THEN
      SELECT p.id INTO match
        FROM vs_job_card_problems p JOIN vs_job_cards e ON e.id = p.job_card_id
       WHERE e.id <> card.id
         AND p.problem_type_id = NEW.problem_type_id
         AND p.approval = 'approved'
         AND e.delivered_at IS NOT NULL
         AND e.delivered_at <= card.received_at
         AND e.delivered_at >= card.received_at - make_interval(days => COALESCE(window_days, 30))
         AND ((card.vehicle_id IS NOT NULL AND e.vehicle_id = card.vehicle_id) OR (card.unit_id IS NOT NULL AND e.unit_id = card.unit_id))
       ORDER BY e.delivered_at DESC
       LIMIT 1;
    END IF;
  END IF;
  NEW.comeback_of_problem_id := match;
  NEW.comeback_state := CASE WHEN match IS NULL THEN NULL ELSE 'suggested' END;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "vs_job_card_problems_comeback" BEFORE INSERT OR UPDATE ON "vs_job_card_problems"
  FOR EACH ROW EXECUTE FUNCTION "vs_job_card_problems_comeback"();

-- Problem-solving records can link problems (both sides of a comeback).
ALTER TABLE "vs_kaizen_links"
  ADD COLUMN "problem_id" uuid NULL,
  ADD CONSTRAINT "vs_kaizen_links_problem_id_fkey" FOREIGN KEY ("problem_id") REFERENCES "vs_job_card_problems" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  DROP CONSTRAINT "vs_kaizen_links_one_subject",
  ADD CONSTRAINT "vs_kaizen_links_one_subject" CHECK (num_nonnulls(deviation_id, andon_call_id, problem_id) = 1);
CREATE INDEX "vs_kaizen_links_problem_idx" ON "vs_kaizen_links" ("problem_id");
CREATE UNIQUE INDEX "vs_kaizen_links_problem_key" ON "vs_kaizen_links" ("kaizen_id", "problem_id") WHERE (problem_id IS NOT NULL);

-- Confirm (starts a problem-solving record linked to both problems; returns its id) or dismiss with a reason.
CREATE FUNCTION "vs_decide_comeback" ("p_problem" uuid, "p_confirm" boolean, "p_note" text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  prob vs_job_card_problems%ROWTYPE;
  earlier vs_job_card_problems%ROWTYPE;
  card vs_job_cards%ROWTYPE;
  earlier_no text;
  kaizen_id uuid;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to decide comebacks';
  END IF;
  SELECT * INTO prob FROM vs_job_card_problems WHERE id = p_problem FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Problem not found'; END IF;
  IF prob.comeback_state IS DISTINCT FROM 'suggested' THEN RAISE EXCEPTION 'This problem is not awaiting a comeback decision'; END IF;
  IF p_confirm IS NULL THEN RAISE EXCEPTION 'Confirm or dismiss'; END IF;
  IF NOT p_confirm AND NULLIF(btrim(p_note), '') IS NULL THEN
    RAISE EXCEPTION 'Say why it is not a comeback';
  END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = prob.job_card_id;
  SELECT * INTO earlier FROM vs_job_card_problems WHERE id = prob.comeback_of_problem_id;
  SELECT job_card_no INTO earlier_no FROM vs_job_cards WHERE id = earlier.job_card_id;

  PERFORM set_config('vehicle_service.comeback', 'on', TRUE);
  UPDATE vs_job_card_problems
     SET comeback_state = CASE WHEN p_confirm THEN 'confirmed' ELSE 'dismissed' END,
         comeback_note = NULLIF(btrim(p_note), ''), comeback_decided_at = timezone('utc', now()), comeback_decided_by = auth.uid()
   WHERE id = prob.id;
  PERFORM set_config('vehicle_service.comeback', 'off', TRUE);

  IF p_confirm THEN
    INSERT INTO vs_kaizens (title, problem_statement, service_type_id)
    VALUES ('Comeback: ' || prob.description || ' (' || card.job_card_no || ' after ' || COALESCE(earlier_no, 'an earlier job card') || ')',
            'Came back with the same problem type after delivery. Earlier: ' || COALESCE(earlier.description, '—')
              || '. Now: ' || prob.description || COALESCE('. ' || NULLIF(btrim(p_note), ''), '') || '.',
            card.service_type_id)
    RETURNING id INTO kaizen_id;
    INSERT INTO vs_kaizen_links (kaizen_id, problem_id) VALUES (kaizen_id, prob.id);
    IF earlier.id IS NOT NULL THEN INSERT INTO vs_kaizen_links (kaizen_id, problem_id) VALUES (kaizen_id, earlier.id); END IF;
  END IF;
  RETURN kaizen_id;
END;
$$;

-- ---------------------------------------------------------------------------------------------
-- Follow-up after delivery, through the contact log
-- ---------------------------------------------------------------------------------------------
ALTER TABLE "vs_customer_contacts"
  ADD COLUMN "purpose" text NOT NULL DEFAULT 'update',
  ADD COLUMN "outcome" text NULL,
  ADD CONSTRAINT "vs_customer_contacts_purpose_check" CHECK (purpose = ANY (ARRAY['update'::text, 'follow_up'::text])),
  ADD CONSTRAINT "vs_customer_contacts_outcome_check" CHECK (
    (outcome IS NULL OR outcome = ANY (ARRAY['all_well'::text, 'problem'::text]))
    AND (purpose = 'follow_up' OR outcome IS NULL)
    AND (NOT (purpose = 'follow_up' AND reached) OR outcome IS NOT NULL)
  );
COMMENT ON COLUMN "vs_customer_contacts"."purpose" IS 'update = during the job (KAN-99); follow_up = after delivery (KAN-102), with an outcome when reached.';

CREATE FUNCTION "vs_log_follow_up" ("p_job_card" uuid, "p_channel" text, "p_reached" boolean, "p_outcome" text, "p_note" text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  contact_id uuid;
BEGIN
  IF NOT (vehicle_service_can('manage_job_cards') OR vehicle_service_can('record_job_charges')) THEN
    RAISE EXCEPTION 'You are not allowed to log customer contacts';
  END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card;
  IF NOT FOUND THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF card.delivered_at IS NULL THEN RAISE EXCEPTION 'A follow-up is after the delivery'; END IF;
  IF p_reached IS NULL THEN RAISE EXCEPTION 'Say whether the customer was reached'; END IF;
  IF p_reached AND p_outcome IS NULL THEN RAISE EXCEPTION 'Say whether all is well'; END IF;
  IF NOT p_reached THEN p_outcome := NULL; END IF;
  IF p_note IS NULL OR btrim(p_note) = '' THEN RAISE EXCEPTION 'Note what the customer said'; END IF;
  INSERT INTO vs_customer_contacts (job_card_id, channel, reached, note, purpose, outcome)
  VALUES (p_job_card, p_channel, p_reached, btrim(p_note), 'follow_up', p_outcome)
  RETURNING id INTO contact_id;
  RETURN contact_id;
END;
$$;

REVOKE ALL ON FUNCTION vs_job_card_problems_comeback() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION vs_decide_comeback(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_decide_comeback(uuid, boolean, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION vs_log_follow_up(uuid, text, boolean, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_log_follow_up(uuid, text, boolean, text, text) TO authenticated, service_role;
