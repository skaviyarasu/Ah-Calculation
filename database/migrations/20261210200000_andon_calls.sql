-- KAN-96: manual andon (TPS "pull the cord"). Anyone who can see job cards raises a call for
-- help on a job card; it shows red on the andon board until the service advisor or Accounts
-- resolve it. Raised, acknowledged and resolved times are kept for response-time reporting.
-- Reasons come from the shared list (vs_deviation_reasons).

-- create "vs_andon_calls" table
CREATE TABLE "vs_andon_calls" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "problem_id" uuid NULL,
  "reason_id" uuid NOT NULL,
  "note" text NULL,
  "raised_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "raised_by" uuid NULL DEFAULT auth.uid(),
  "acknowledged_at" timestamptz NULL,
  "acknowledged_by" uuid NULL,
  "resolved_at" timestamptz NULL,
  "resolved_by" uuid NULL,
  "resolution" text NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_andon_calls_acknowledged_by_fkey" FOREIGN KEY ("acknowledged_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_andon_calls_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_andon_calls_problem_id_fkey" FOREIGN KEY ("problem_id") REFERENCES "vs_job_card_problems" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_andon_calls_raised_by_fkey" FOREIGN KEY ("raised_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_andon_calls_reason_id_fkey" FOREIGN KEY ("reason_id") REFERENCES "vs_deviation_reasons" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_andon_calls_resolved_by_fkey" FOREIGN KEY ("resolved_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_andon_calls_acknowledged_after_raised" CHECK ((acknowledged_at IS NULL) OR (acknowledged_at >= raised_at)),
  CONSTRAINT "vs_andon_calls_resolved_check" CHECK ((resolved_at IS NULL) OR ((resolved_at >= raised_at) AND (acknowledged_at IS NOT NULL) AND (resolution IS NOT NULL) AND (btrim(resolution) <> ''::text)))
);
CREATE INDEX "vs_andon_calls_card_idx" ON "vs_andon_calls" ("job_card_id", "raised_at");
CREATE INDEX "vs_andon_calls_open_idx" ON "vs_andon_calls" ("raised_at") WHERE (resolved_at IS NULL);
CREATE INDEX "vs_andon_calls_problem_idx" ON "vs_andon_calls" ("problem_id");
CREATE INDEX "vs_andon_calls_reason_idx" ON "vs_andon_calls" ("reason_id");
COMMENT ON TABLE "vs_andon_calls" IS 'Calls for help on a job card (andon). Written only by vs_raise_andon / vs_acknowledge_andon / vs_resolve_andon.';
ALTER TABLE "vs_andon_calls" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Andon calls readable" ON "vs_andon_calls" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

COMMENT ON TABLE "vs_deviation_reasons" IS 'Reasons offered when explaining a deviation from the planned time, and when raising an andon call.';

-- Anyone who can see job cards may pull the cord.
CREATE FUNCTION "vs_raise_andon" ("p_job_card" uuid, "p_problem" uuid, "p_reason" uuid, "p_note" text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card_status TEXT;
  call_id UUID;
BEGIN
  IF NOT vehicle_service_can('view_job_cards') THEN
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

CREATE FUNCTION "vs_acknowledge_andon" ("p_call" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT (vehicle_service_can('manage_job_cards') OR vehicle_service_can('record_job_charges')) THEN
    RAISE EXCEPTION 'You are not allowed to respond to andon calls';
  END IF;
  UPDATE vs_andon_calls SET acknowledged_at = timezone('utc', now()), acknowledged_by = auth.uid()
   WHERE id = p_call AND acknowledged_at IS NULL AND resolved_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Andon call not found, or already answered'; END IF;
END;
$$;

-- Resolving also acknowledges a call nobody acknowledged yet.
CREATE FUNCTION "vs_resolve_andon" ("p_call" uuid, "p_resolution" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  at TIMESTAMPTZ := timezone('utc', now());
BEGIN
  IF NOT (vehicle_service_can('manage_job_cards') OR vehicle_service_can('record_job_charges')) THEN
    RAISE EXCEPTION 'You are not allowed to respond to andon calls';
  END IF;
  IF p_resolution IS NULL OR btrim(p_resolution) = '' THEN
    RAISE EXCEPTION 'Say how the call was resolved';
  END IF;
  UPDATE vs_andon_calls
     SET acknowledged_at = COALESCE(acknowledged_at, at), acknowledged_by = COALESCE(acknowledged_by, auth.uid()),
         resolved_at = at, resolved_by = auth.uid(), resolution = btrim(p_resolution)
   WHERE id = p_call AND resolved_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Andon call not found, or already resolved'; END IF;
END;
$$;

REVOKE ALL ON FUNCTION vs_raise_andon(uuid, uuid, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION vs_acknowledge_andon(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION vs_resolve_andon(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_raise_andon(uuid, uuid, uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION vs_acknowledge_andon(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION vs_resolve_andon(uuid, text) TO authenticated, service_role;
