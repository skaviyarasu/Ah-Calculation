-- KAN-235: the marketing admin keeps the list of expos; members pick the expo from the open ones.
-- mk_expo_leads.expo_id links a lead to its expo; event_name stays the name saved with the lead (filled from the
-- expo by a trigger). A closed expo takes no new leads. Expos are never deleted (close instead).

-- create "mk_expos" table
CREATE TABLE "mk_expos" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "place" text NULL,
  "starts_on" date NULL,
  "ends_on" date NULL,
  "active" boolean NOT NULL DEFAULT true,
  "created_by" uuid NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "mk_expos_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "mk_expos_name_check" CHECK ((length(btrim(name)) >= 1) AND (length(name) <= 120)),
  CONSTRAINT "mk_expos_place_check" CHECK (length(place) <= 120),
  CONSTRAINT "mk_expos_dates_check" CHECK ((starts_on IS NULL) OR (ends_on IS NULL) OR (ends_on >= starts_on))
);
-- create index "mk_expos_name_idx" to table: "mk_expos"
CREATE UNIQUE INDEX "mk_expos_name_idx" ON "mk_expos" ((lower(btrim(name))));
-- set comment to table: "mk_expos"
COMMENT ON TABLE "mk_expos" IS 'Expos and events the marketing team records leads at, kept by the marketing admin: name (unique, case ignored), place, dates; closed (active false) after the event, never deleted (KAN-235).';
-- enable row-level security for "mk_expos" table
ALTER TABLE "mk_expos" ENABLE ROW LEVEL SECURITY;

-- create "mk_expos_stamp" function
CREATE FUNCTION "mk_expos_stamp" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.created_by := OLD.created_by;
  NEW.created_at := OLD.created_at;
  NEW.updated_at := timezone('utc'::text, now());
  RETURN NEW;
END;
$$;
-- create trigger "mk_expos_stamp"
CREATE TRIGGER "mk_expos_stamp" BEFORE UPDATE ON "mk_expos" FOR EACH ROW EXECUTE FUNCTION "mk_expos_stamp"();

-- create policy "Expos readable"
CREATE POLICY "Expos readable" ON "mk_expos" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mk_can('record_expo_leads'));
-- create policy "Expos added"
CREATE POLICY "Expos added" ON "mk_expos" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (mk_can('admin_marketing'));
-- create policy "Expos changed"
CREATE POLICY "Expos changed" ON "mk_expos" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (mk_can('admin_marketing')) WITH CHECK (mk_can('admin_marketing'));

-- modify "mk_expo_leads" table
ALTER TABLE "mk_expo_leads" ADD COLUMN "expo_id" uuid NULL, ADD CONSTRAINT "mk_expo_leads_expo_id_fkey" FOREIGN KEY ("expo_id") REFERENCES "mk_expos" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT;
-- create index "mk_expo_leads_expo_id_idx" to table: "mk_expo_leads"
CREATE INDEX "mk_expo_leads_expo_id_idx" ON "mk_expo_leads" ("expo_id");

-- create "mk_expo_leads_expo" function
CREATE FUNCTION "mk_expo_leads_expo" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  e mk_expos%ROWTYPE;
BEGIN
  IF NEW.expo_id IS NULL OR (TG_OP = 'UPDATE' AND NEW.expo_id IS NOT DISTINCT FROM OLD.expo_id) THEN
    RETURN NEW;
  END IF;
  SELECT * INTO e FROM mk_expos WHERE id = NEW.expo_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This expo is not in the list.' USING ERRCODE = 'foreign_key_violation';
  END IF;
  IF NOT e.active THEN
    RAISE EXCEPTION 'This expo is closed. Pick an open expo, or ask the marketing admin to open it again.' USING ERRCODE = 'check_violation';
  END IF;
  NEW.event_name := e.name;
  RETURN NEW;
END;
$$;
-- set comment to function: "mk_expo_leads_expo"
COMMENT ON FUNCTION "mk_expo_leads_expo" IS 'KAN-235: a lead given an expo takes its name as event_name; a closed expo takes no new leads (leads already there keep it).';
-- create trigger "mk_expo_leads_expo"
CREATE TRIGGER "mk_expo_leads_expo" BEFORE INSERT OR UPDATE OF "expo_id" ON "mk_expo_leads" FOR EACH ROW EXECUTE FUNCTION "mk_expo_leads_expo"();

-- The expos already used: one per name (case and spaces ignored, the most used spelling), dates from the leads,
-- open if a lead was recorded in the last 30 days.
INSERT INTO mk_expos (name, starts_on, ends_on, active, created_by)
SELECT DISTINCT ON (lower(btrim(event_name))) btrim(event_name), first_day, last_day, last_day >= (timezone('Asia/Kolkata', now()))::date - 30, NULL
  FROM (
    SELECT event_name,
           count(*) OVER (PARTITION BY btrim(event_name)) AS uses,
           min((created_at AT TIME ZONE 'Asia/Kolkata')::date) OVER (PARTITION BY lower(btrim(event_name))) AS first_day,
           max((created_at AT TIME ZONE 'Asia/Kolkata')::date) OVER (PARTITION BY lower(btrim(event_name))) AS last_day
      FROM mk_expo_leads
  ) x
 ORDER BY lower(btrim(event_name)), uses DESC, btrim(event_name);

-- Link the leads to them as they were saved (leads handed to Sales are locked by mk_expo_leads_stamp, and the
-- saved name must not change, so the user triggers are off for this one update).
ALTER TABLE mk_expo_leads DISABLE TRIGGER USER;
UPDATE mk_expo_leads l SET expo_id = e.id FROM mk_expos e WHERE lower(btrim(l.event_name)) = lower(btrim(e.name));
ALTER TABLE mk_expo_leads ENABLE TRIGGER USER;
