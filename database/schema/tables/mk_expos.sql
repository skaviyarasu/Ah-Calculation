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
