-- atlas:import vs_kaizens.sql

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
  CONSTRAINT "vs_kaizen_countermeasures_checked_check" CHECK (((checked_at IS NULL) = (effective IS NULL)) AND ((checked_at IS NULL) OR (done_at IS NOT NULL))),
  CONSTRAINT "vs_kaizen_countermeasures_owner_check" CHECK (btrim(owner) <> ''::text)
);
-- create index "vs_kaizen_countermeasures_kaizen_idx" to table: "vs_kaizen_countermeasures"
CREATE INDEX "vs_kaizen_countermeasures_kaizen_idx" ON "vs_kaizen_countermeasures" ("kaizen_id");
-- set comment to table: "vs_kaizen_countermeasures"
COMMENT ON TABLE "vs_kaizen_countermeasures" IS 'Actions against a root cause: owner and due date, then done, then checked for effect.';
-- enable row-level security for "vs_kaizen_countermeasures" table
ALTER TABLE "vs_kaizen_countermeasures" ENABLE ROW LEVEL SECURITY;
