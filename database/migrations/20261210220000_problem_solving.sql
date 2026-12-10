-- KAN-97: problem solving (TPS kaizen). A record states a problem, asks up to five whys, names
-- the root cause and tracks countermeasures (owner, due date, done, effectiveness check). It links
-- any number of deviations (KAN-95) and andon calls (KAN-96), from any job cards.
-- Service advisor / Accounts edit; everyone who can see job cards reads.
-- Closing needs a root cause and every countermeasure done and checked, at least one effective;
-- a closed record is read-only until reopened. Both rules are enforced by triggers.

-- create "vs_kaizens" table
CREATE TABLE "vs_kaizens" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "kaizen_no" integer NOT NULL GENERATED ALWAYS AS IDENTITY,
  "title" text NOT NULL,
  "problem_statement" text NULL,
  "service_type_id" uuid NULL,
  "whys" text[] NOT NULL DEFAULT '{}',
  "root_cause" text NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "created_by" uuid NULL DEFAULT auth.uid(),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "closed_at" timestamptz NULL,
  "closed_by" uuid NULL,
  "close_note" text NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_kaizens_kaizen_no_key" UNIQUE ("kaizen_no"),
  CONSTRAINT "vs_kaizens_closed_by_fkey" FOREIGN KEY ("closed_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_kaizens_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_kaizens_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "vs_service_types" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_kaizens_title_check" CHECK (btrim(title) <> ''::text),
  CONSTRAINT "vs_kaizens_whys_check" CHECK (cardinality(whys) <= 5)
);
CREATE INDEX "vs_kaizens_open_idx" ON "vs_kaizens" ("created_at") WHERE (closed_at IS NULL);
CREATE INDEX "vs_kaizens_service_type_idx" ON "vs_kaizens" ("service_type_id");
COMMENT ON TABLE "vs_kaizens" IS 'Problem-solving records (TPS kaizen): problem, five whys, root cause; countermeasures and linked deviations / andon calls hang off it.';
ALTER TABLE "vs_kaizens" ENABLE ROW LEVEL SECURITY;

-- create "vs_kaizen_countermeasures" table
CREATE TABLE "vs_kaizen_countermeasures" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "kaizen_id" uuid NOT NULL,
  "action" text NOT NULL,
  "owner" text NOT NULL,
  "due_date" date NOT NULL,
  "done_at" timestamptz NULL,
  "done_note" text NULL,
  "check_on" date NULL,
  "checked_at" timestamptz NULL,
  "effective" boolean NULL,
  "check_note" text NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_kaizen_countermeasures_kaizen_id_fkey" FOREIGN KEY ("kaizen_id") REFERENCES "vs_kaizens" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_kaizen_countermeasures_action_check" CHECK (btrim(action) <> ''::text),
  CONSTRAINT "vs_kaizen_countermeasures_owner_check" CHECK (btrim(owner) <> ''::text),
  CONSTRAINT "vs_kaizen_countermeasures_checked_check" CHECK (((checked_at IS NULL) = (effective IS NULL)) AND ((checked_at IS NULL) OR (done_at IS NOT NULL)))
);
CREATE INDEX "vs_kaizen_countermeasures_kaizen_idx" ON "vs_kaizen_countermeasures" ("kaizen_id");
COMMENT ON TABLE "vs_kaizen_countermeasures" IS 'Actions against a root cause: owner and due date, then done, then checked for effect.';
ALTER TABLE "vs_kaizen_countermeasures" ENABLE ROW LEVEL SECURITY;

-- create "vs_kaizen_links" table
CREATE TABLE "vs_kaizen_links" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "kaizen_id" uuid NOT NULL,
  "deviation_id" uuid NULL,
  "andon_call_id" uuid NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_kaizen_links_andon_call_id_fkey" FOREIGN KEY ("andon_call_id") REFERENCES "vs_andon_calls" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_kaizen_links_deviation_id_fkey" FOREIGN KEY ("deviation_id") REFERENCES "vs_job_card_deviations" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_kaizen_links_kaizen_id_fkey" FOREIGN KEY ("kaizen_id") REFERENCES "vs_kaizens" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_kaizen_links_one_subject" CHECK (num_nonnulls(deviation_id, andon_call_id) = 1)
);
CREATE UNIQUE INDEX "vs_kaizen_links_andon_key" ON "vs_kaizen_links" ("kaizen_id", "andon_call_id") WHERE (andon_call_id IS NOT NULL);
CREATE INDEX "vs_kaizen_links_andon_call_idx" ON "vs_kaizen_links" ("andon_call_id");
CREATE UNIQUE INDEX "vs_kaizen_links_deviation_key" ON "vs_kaizen_links" ("kaizen_id", "deviation_id") WHERE (deviation_id IS NOT NULL);
CREATE INDEX "vs_kaizen_links_deviation_idx" ON "vs_kaizen_links" ("deviation_id");
COMMENT ON TABLE "vs_kaizen_links" IS 'Deviations and andon calls a problem-solving record covers.';
ALTER TABLE "vs_kaizen_links" ENABLE ROW LEVEL SECURITY;

-- Closing rules, read-only while closed, updated_at.
CREATE FUNCTION "vs_kaizens_before_update" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  pending INTEGER;
BEGIN
  IF OLD.closed_at IS NOT NULL AND NEW.closed_at IS NOT NULL THEN
    RAISE EXCEPTION 'The record is closed; reopen it to change it';
  END IF;
  IF OLD.closed_at IS NULL AND NEW.closed_at IS NOT NULL THEN
    IF NEW.root_cause IS NULL OR btrim(NEW.root_cause) = '' THEN
      RAISE EXCEPTION 'Give the root cause before closing';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM vs_kaizen_countermeasures WHERE kaizen_id = NEW.id) THEN
      RAISE EXCEPTION 'Add a countermeasure before closing';
    END IF;
    SELECT count(*) INTO pending FROM vs_kaizen_countermeasures WHERE kaizen_id = NEW.id AND checked_at IS NULL;
    IF pending > 0 THEN
      RAISE EXCEPTION 'Every countermeasure must be done and checked before closing (% not checked)', pending;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM vs_kaizen_countermeasures WHERE kaizen_id = NEW.id AND effective) THEN
      RAISE EXCEPTION 'No countermeasure was effective; add another before closing';
    END IF;
    NEW.closed_by := auth.uid();
  END IF;
  IF NEW.closed_at IS NULL THEN
    NEW.closed_by := NULL;
    NEW.close_note := NULL;
  END IF;
  NEW.updated_at := timezone('utc', now());
  RETURN NEW;
END;
$$;
CREATE TRIGGER "vs_kaizens_before_update" BEFORE UPDATE ON "vs_kaizens" FOR EACH ROW EXECUTE FUNCTION "vs_kaizens_before_update"();

-- Countermeasures of a closed record can't change.
CREATE FUNCTION "vs_kaizen_countermeasures_before_write" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM vs_kaizens WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.kaizen_id ELSE NEW.kaizen_id END AND closed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'The record is closed; reopen it to change it';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  -- Undoing "done" clears the check too.
  IF NEW.done_at IS NULL THEN
    NEW.checked_at := NULL;
    NEW.effective := NULL;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "vs_kaizen_countermeasures_before_write" BEFORE INSERT OR UPDATE OR DELETE ON "vs_kaizen_countermeasures" FOR EACH ROW EXECUTE FUNCTION "vs_kaizen_countermeasures_before_write"();

REVOKE ALL ON FUNCTION vs_kaizens_before_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION vs_kaizen_countermeasures_before_write() FROM PUBLIC, anon, authenticated;

CREATE POLICY "Kaizens readable" ON "vs_kaizens" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
CREATE POLICY "Kaizens managed" ON "vs_kaizens" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_job_cards'::text) OR vehicle_service_can('record_job_charges'::text)) WITH CHECK (vehicle_service_can('manage_job_cards'::text) OR vehicle_service_can('record_job_charges'::text));
CREATE POLICY "Kaizen countermeasures readable" ON "vs_kaizen_countermeasures" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
CREATE POLICY "Kaizen countermeasures managed" ON "vs_kaizen_countermeasures" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_job_cards'::text) OR vehicle_service_can('record_job_charges'::text)) WITH CHECK (vehicle_service_can('manage_job_cards'::text) OR vehicle_service_can('record_job_charges'::text));
CREATE POLICY "Kaizen links readable" ON "vs_kaizen_links" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
CREATE POLICY "Kaizen links managed" ON "vs_kaizen_links" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_job_cards'::text) OR vehicle_service_can('record_job_charges'::text)) WITH CHECK (vehicle_service_can('manage_job_cards'::text) OR vehicle_service_can('record_job_charges'::text));
