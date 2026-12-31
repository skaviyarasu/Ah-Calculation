-- Checklist questions: a check can be a question answered Yes / No (with the answer that means a problem),
-- and can ask for a photo when it is a problem. The result is still stored as ok / not_ok / na.
-- Existing checks and answers stay as they are.

ALTER TABLE "vs_checklist_items"
  ADD COLUMN "answer_format" text NOT NULL DEFAULT 'ok',
  ADD COLUMN "problem_answer" text NULL,
  ADD COLUMN "photo_when_not_ok" boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT "vs_checklist_items_answer_format_check" CHECK (((answer_format = 'ok'::text) AND (problem_answer IS NULL)) OR ((answer_format = 'yes_no'::text) AND (problem_answer IS NOT NULL) AND (problem_answer = ANY (ARRAY['yes'::text, 'no'::text])))),
  ADD CONSTRAINT "vs_checklist_items_action_format_check" CHECK ((action_label IS NULL) OR ((answer_format = 'ok'::text) AND (NOT photo_when_not_ok)));
COMMENT ON COLUMN "vs_checklist_items"."answer_format" IS 'How the check is answered: ok = OK / Not OK / N/A; yes_no = a question answered Yes / No / N/A.';
COMMENT ON COLUMN "vs_checklist_items"."problem_answer" IS 'Question (yes_no) only: the answer that means a problem (yes or no); it is stored as result not_ok.';
COMMENT ON COLUMN "vs_checklist_items"."photo_when_not_ok" IS 'The technician must add a photo when the check is a problem.';

ALTER TABLE "vs_job_card_checks"
  ADD COLUMN "answer_format" text NOT NULL DEFAULT 'ok',
  ADD COLUMN "problem_answer" text NULL,
  ADD COLUMN "photo_when_not_ok" boolean NOT NULL DEFAULT false,
  ADD COLUMN "photo_path" text NULL,
  ADD CONSTRAINT "vs_job_card_checks_answer_format_check" CHECK (((answer_format = 'ok'::text) AND (problem_answer IS NULL)) OR ((answer_format = 'yes_no'::text) AND (problem_answer IS NOT NULL) AND (problem_answer = ANY (ARRAY['yes'::text, 'no'::text])))),
  ADD CONSTRAINT "vs_job_card_checks_action_format_check" CHECK ((action_label IS NULL) OR ((answer_format = 'ok'::text) AND (NOT photo_when_not_ok)));
COMMENT ON COLUMN "vs_job_card_checks"."answer_format" IS 'Copied from the checklist item. How the check is answered: ok = OK / Not OK / N/A; yes_no = a question answered Yes / No / N/A.';
COMMENT ON COLUMN "vs_job_card_checks"."problem_answer" IS 'Copied from the checklist item. Question (yes_no) only: the answer that means a problem (yes or no); it is stored as result not_ok.';
COMMENT ON COLUMN "vs_job_card_checks"."photo_when_not_ok" IS 'Copied from the checklist item. The technician must add a photo when the check is a problem.';
COMMENT ON COLUMN "vs_job_card_checks"."photo_path" IS 'Photo of the problem in the storage bucket service-check-photos: job card id / check id / file; only with result not_ok.';

CREATE OR REPLACE FUNCTION "vs_job_cards_add_general_checks" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO vs_job_card_checks (job_card_id, checklist_item_id, label, sort_order, action_label, answer_format, problem_answer, photo_when_not_ok)
  SELECT NEW.id, i.id, i.label, i.sort_order, i.action_label, i.answer_format, i.problem_answer, i.photo_when_not_ok
  FROM vs_checklist_items i
  WHERE i.problem_type_id IS NULL AND i.service_type_id = NEW.service_type_id AND i.active
    AND (i.unit_kind IS NULL OR i.unit_kind = (SELECT u.kind FROM vs_units u WHERE u.id = NEW.unit_id))
    AND (i.visit_kinds IS NULL OR NEW.visit_kind = ANY (i.visit_kinds));
  -- KAN-126: a general service gets its package as its first problem. KAN-127: a field service gets the field visit charge.
  IF NEW.visit_kind IN ('general', 'field') THEN
    INSERT INTO vs_job_card_problems (job_card_id, description, source, problem_type_id, sort_order)
    SELECT NEW.id, t.name, 'customer', t.id, 0
      FROM vs_problem_types t
     WHERE t.service_type_id = NEW.service_type_id AND t.active
       AND ((NEW.visit_kind = 'general' AND t.is_package) OR (NEW.visit_kind = 'field' AND t.is_field_fee));
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION "vs_job_card_problems_type_checks" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.problem_type_id IS NOT DISTINCT FROM OLD.problem_type_id THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    DELETE FROM vs_job_card_checks c
    WHERE c.problem_id = NEW.id AND c.result IS NULL AND c.checklist_item_id IS NOT NULL;
  END IF;
  IF NEW.problem_type_id IS NOT NULL THEN
    INSERT INTO vs_job_card_checks (job_card_id, problem_id, checklist_item_id, label, sort_order, answer_format, problem_answer, photo_when_not_ok)
    SELECT NEW.job_card_id, NEW.id, i.id, i.label, i.sort_order, i.answer_format, i.problem_answer, i.photo_when_not_ok
    FROM vs_checklist_items i
    WHERE i.problem_type_id = NEW.problem_type_id AND i.active
      AND NOT EXISTS (SELECT 1 FROM vs_job_card_checks c WHERE c.problem_id = NEW.id AND c.checklist_item_id = i.id);
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION "vs_set_visit_kind" ("p_job_card" uuid, "p_kind" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  st vs_service_types%ROWTYPE;
  v_unit_kind text;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to change job cards';
  END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Job card not found'; END IF;
  SELECT * INTO st FROM vs_service_types WHERE id = card.service_type_id;
  IF NOT st.uses_visit_kinds THEN RAISE EXCEPTION '% job cards have no visit kind', st.name; END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('general', 'problem', 'field') THEN
    RAISE EXCEPTION 'Choose General service, Problem attending only or Field service';
  END IF;
  IF card.status <> 'open' OR card.phase <> 'inspection' THEN
    RAISE EXCEPTION 'The visit kind can only change while the job card is in Inspection';
  END IF;
  IF card.visit_kind IS NOT DISTINCT FROM p_kind THEN RETURN; END IF;
  IF card.picked_up_at IS NOT NULL THEN
    RAISE EXCEPTION 'The vehicle was picked up from a field visit; the visit kind stays Field service';
  END IF;
  IF p_kind = 'field' AND card.site_address IS NULL THEN
    RAISE EXCEPTION 'Enter the site address first, then change to Field service';
  END IF;

  -- Leaving a general service or a field service: its package or travel fee goes, unless work or charges are recorded on it.
  IF card.visit_kind IN ('general', 'field') THEN
    IF EXISTS (SELECT 1 FROM vs_job_card_problems p JOIN vs_problem_types t ON t.id = p.problem_type_id
                WHERE p.job_card_id = card.id AND (t.is_package OR t.is_field_fee)
                  AND (EXISTS (SELECT 1 FROM vs_job_card_stage_logs l WHERE l.problem_id = p.id)
                       OR EXISTS (SELECT 1 FROM vs_job_card_labour b WHERE b.problem_id = p.id)
                       OR EXISTS (SELECT 1 FROM vs_job_card_spares s WHERE s.problem_id = p.id))) THEN
      RAISE EXCEPTION 'Work or charges are recorded on the %; remove them first',
        CASE WHEN card.visit_kind = 'general' THEN 'general service package' ELSE 'field visit charge' END;
    END IF;
    DELETE FROM vs_job_card_problems p USING vs_problem_types t
     WHERE p.job_card_id = card.id AND t.id = p.problem_type_id AND (t.is_package OR t.is_field_fee);
  END IF;

  -- The general checklist follows the visit kind; answered checks stay.
  DELETE FROM vs_job_card_checks c USING vs_checklist_items i
   WHERE c.job_card_id = card.id AND c.problem_id IS NULL AND c.result IS NULL AND c.raised_problem_id IS NULL
     AND i.id = c.checklist_item_id AND i.visit_kinds IS NOT NULL AND NOT (p_kind = ANY (i.visit_kinds));
  SELECT u.kind INTO v_unit_kind FROM vs_units u WHERE u.id = card.unit_id;
  INSERT INTO vs_job_card_checks (job_card_id, checklist_item_id, label, sort_order, action_label, answer_format, problem_answer, photo_when_not_ok)
  SELECT card.id, i.id, i.label, i.sort_order, i.action_label, i.answer_format, i.problem_answer, i.photo_when_not_ok
    FROM vs_checklist_items i
   WHERE i.problem_type_id IS NULL AND i.service_type_id = card.service_type_id AND i.active
     AND (i.unit_kind IS NULL OR i.unit_kind = v_unit_kind)
     AND (i.visit_kinds IS NULL OR p_kind = ANY (i.visit_kinds))
     AND NOT EXISTS (SELECT 1 FROM vs_job_card_checks c WHERE c.job_card_id = card.id AND c.problem_id IS NULL AND c.checklist_item_id = i.id);

  IF p_kind IN ('general', 'field') THEN
    INSERT INTO vs_job_card_problems (job_card_id, description, source, problem_type_id, sort_order)
    SELECT card.id, t.name, 'customer', t.id, 0
      FROM vs_problem_types t
     WHERE t.service_type_id = card.service_type_id AND t.active
       AND ((p_kind = 'general' AND t.is_package) OR (p_kind = 'field' AND t.is_field_fee))
       AND NOT EXISTS (SELECT 1 FROM vs_job_card_problems p WHERE p.job_card_id = card.id AND p.problem_type_id = t.id);
  END IF;

  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards SET visit_kind = p_kind WHERE id = card.id;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;
COMMENT ON FUNCTION "vs_set_visit_kind" IS 'The service advisor changes the visit kind during inspection: unanswered general checks follow it, answered ones stay; the general service package or the field visit charge is added or removed (KAN-126, KAN-127).';

CREATE OR REPLACE FUNCTION "vs_job_card_checks_before_write" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.result IS DISTINCT FROM OLD.result THEN
    IF NEW.result IS NULL THEN
      NEW.checked_by := NULL;
      NEW.checked_at := NULL;
      NEW.technician_id := NULL;
    ELSE
      NEW.checked_by := auth.uid();
      NEW.checked_at := timezone('utc', now());
      -- KAN-110: the technician linked to the login, when a technician answers.
      NEW.technician_id := vs_my_technician_id();
    END IF;
  END IF;
  -- A photo shows the problem: it goes when the answer is no longer a problem, and it must be this check's own file.
  IF NEW.result IS DISTINCT FROM 'not_ok' THEN
    NEW.photo_path := NULL;
  ELSIF NEW.photo_path IS NOT NULL AND NEW.photo_path !~ ('^' || NEW.job_card_id || '/' || NEW.id || '/[0-9a-f-]{36}\.jpg$') THEN
    RAISE EXCEPTION 'This photo belongs to another check';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION "vs_raise_problem_from_check" ("p_check" uuid) RETURNS uuid LANGUAGE plpgsql SET "search_path" = public AS $$
DECLARE
  chk vs_job_card_checks%ROWTYPE;
  new_id UUID;
BEGIN
  SELECT * INTO chk FROM vs_job_card_checks WHERE id = p_check FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Check not found'; END IF;
  IF chk.result IS DISTINCT FROM 'not_ok' THEN RAISE EXCEPTION 'Only a Not OK check can be raised as a problem'; END IF;
  IF chk.raised_problem_id IS NOT NULL THEN RAISE EXCEPTION 'This check has already been raised as a problem'; END IF;
  INSERT INTO vs_job_card_problems (job_card_id, description, source, sort_order)
  SELECT chk.job_card_id,
         -- A question reads "Is there water inside? Yes: ...".
         chk.label || CASE WHEN chk.answer_format = 'yes_no' THEN ' ' || initcap(chk.problem_answer) ELSE '' END || COALESCE(': ' || NULLIF(trim(chk.notes), ''), ''),
         'inspection',
         COALESCE(max(p.sort_order), 0) + 1
  FROM vs_job_card_problems p WHERE p.job_card_id = chk.job_card_id
  RETURNING id INTO new_id;
  UPDATE vs_job_card_checks SET raised_problem_id = new_id WHERE id = p_check;
  RETURN new_id;
END;
$$;

-- One more, optional, argument: the photo. Calls without it keep working.
DROP FUNCTION "vs_answer_my_check" (uuid, text, text);
CREATE FUNCTION "vs_answer_my_check" ("p_check" uuid, "p_result" text, "p_notes" text, "p_photo" text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  me uuid := vs_my_technician_id();
  card vs_job_cards%ROWTYPE;
  chk vs_job_card_checks%ROWTYPE;
BEGIN
  IF NOT (vehicle_service_can('record_own_work') OR vehicle_service_can('manage_job_cards')) THEN
    RAISE EXCEPTION 'You are not allowed to record work';
  END IF;
  SELECT * INTO chk FROM vs_job_card_checks WHERE id = p_check FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Check not found'; END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = chk.job_card_id;
  IF me IS NULL OR card.inspection_technician_id IS DISTINCT FROM me THEN RAISE EXCEPTION 'This inspection is not assigned to you'; END IF;
  IF card.status <> 'open' OR card.phase <> 'inspection' THEN RAISE EXCEPTION 'The job card is no longer in Inspection'; END IF;
  IF card.inspection_done_at IS NOT NULL THEN RAISE EXCEPTION 'The inspection is already finished'; END IF;
  IF NOT EXISTS (SELECT 1 FROM vs_job_card_stage_logs l WHERE l.job_card_id = card.id AND l.problem_id IS NULL AND l.technician_id = me
                  AND l.ended_at IS NULL AND l.stage_id = vs_inspection_stage_of(card.id)) THEN
    RAISE EXCEPTION 'Start the inspection first';
  END IF;
  IF chk.answer_format = 'yes_no' AND p_result IS NOT NULL AND p_result NOT IN ('ok', 'not_ok', 'na') THEN RAISE EXCEPTION 'Choose Yes, No or Not applicable'; END IF;
  IF p_result = 'not_ok' AND chk.photo_when_not_ok AND COALESCE(p_photo, chk.photo_path) IS NULL THEN RAISE EXCEPTION 'Add a photo of the problem'; END IF;
  IF chk.action_label IS NULL THEN
    IF p_result IS NOT NULL AND p_result NOT IN ('ok', 'not_ok', 'na') THEN RAISE EXCEPTION 'Choose OK, Not OK or Not applicable'; END IF;
    IF p_result = 'not_ok' AND NULLIF(btrim(p_notes), '') IS NULL THEN RAISE EXCEPTION 'Type what is wrong'; END IF;
  ELSE
    -- KAN-125: a check with an action (e.g. charge the battery).
    IF p_result IS NOT NULL AND p_result NOT IN ('ok', 'action_pending', 'action_done', 'not_ok', 'na') THEN
      RAISE EXCEPTION 'Choose OK, Action started, Action done, Couldn''t do it or Not applicable';
    END IF;
    IF p_result = 'not_ok' AND NULLIF(btrim(p_notes), '') IS NULL THEN RAISE EXCEPTION 'Type why the action could not be done'; END IF;
  END IF;
  UPDATE vs_job_card_checks SET result = p_result, notes = NULLIF(btrim(p_notes), ''), photo_path = COALESCE(p_photo, photo_path) WHERE id = p_check;
END;
$$;
COMMENT ON FUNCTION "vs_answer_my_check" IS 'A technician records a check of the inspection assigned to them, while it runs (KAN-110).';

CREATE FUNCTION "vs_check_photo_allowed" ("p_name" text, "p_write" boolean) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
BEGIN
  IF p_name IS NULL OR p_name !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$' THEN RETURN false; END IF;
  SELECT j.* INTO card FROM vs_job_cards j JOIN vs_job_card_checks c ON c.job_card_id = j.id
   WHERE j.id = split_part(p_name, '/', 1)::uuid AND c.id = split_part(p_name, '/', 2)::uuid;
  IF NOT FOUND THEN RETURN false; END IF;
  IF p_write THEN
    RETURN card.status = 'open' AND (vehicle_service_can('manage_job_cards')
      OR (vehicle_service_can('record_own_work') AND card.inspection_done_at IS NULL AND COALESCE(card.inspection_technician_id = vs_my_technician_id(), false)));
  END IF;
  RETURN vehicle_service_can('view_job_cards') OR (vehicle_service_can('record_own_work') AND vs_job_card_is_mine(card.id));
EXCEPTION WHEN invalid_text_representation THEN
  RETURN false;
END;
$$;
COMMENT ON FUNCTION "vs_check_photo_allowed" IS 'May the signed-in user add (p_write) or see the check photo with this file name (job card id / check id / file)? Used by the storage policies of service-check-photos.';

REVOKE ALL ON FUNCTION vs_answer_my_check(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_answer_my_check(uuid, text, text, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION vs_check_photo_allowed(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_check_photo_allowed(text, boolean) TO authenticated, service_role;

-- The private photo store (Supabase storage, not tracked by Atlas; also in storage-setup.sql). No change or delete from the app.
DO $$
BEGIN
  IF to_regclass('storage.objects') IS NOT NULL THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES ('service-check-photos', 'service-check-photos', false, 3145728, ARRAY['image/jpeg'])
    ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
    DROP POLICY IF EXISTS "Check photos added" ON storage.objects;
    CREATE POLICY "Check photos added" ON storage.objects
      FOR INSERT TO authenticated WITH CHECK (bucket_id = 'service-check-photos' AND public.vs_check_photo_allowed(name, true));
    DROP POLICY IF EXISTS "Check photos read" ON storage.objects;
    CREATE POLICY "Check photos read" ON storage.objects
      FOR SELECT TO authenticated USING (bucket_id = 'service-check-photos' AND public.vs_check_photo_allowed(name, false));
  END IF;
END $$;
