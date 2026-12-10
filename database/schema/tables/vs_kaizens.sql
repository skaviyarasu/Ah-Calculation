-- atlas:import vs_service_types.sql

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
-- create index "vs_kaizens_open_idx" to table: "vs_kaizens"
CREATE INDEX "vs_kaizens_open_idx" ON "vs_kaizens" ("created_at") WHERE (closed_at IS NULL);
-- create index "vs_kaizens_service_type_idx" to table: "vs_kaizens"
CREATE INDEX "vs_kaizens_service_type_idx" ON "vs_kaizens" ("service_type_id");
-- set comment to table: "vs_kaizens"
COMMENT ON TABLE "vs_kaizens" IS 'Problem-solving records (TPS kaizen): problem, five whys, root cause; countermeasures and linked deviations / andon calls hang off it.';
-- enable row-level security for "vs_kaizens" table
ALTER TABLE "vs_kaizens" ENABLE ROW LEVEL SECURITY;
