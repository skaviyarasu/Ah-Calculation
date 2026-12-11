-- create "vs_non_productive_reasons" table
CREATE TABLE "vs_non_productive_reasons" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "sort_order" integer NOT NULL DEFAULT 0,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_non_productive_reasons_name_check" CHECK (btrim(name) <> ''::text)
);
COMMENT ON TABLE "vs_non_productive_reasons" IS 'Reasons a technician records for time not on a job (KAN-111), e.g. waiting for a job, training, cleaning.';
ALTER TABLE "vs_non_productive_reasons" ENABLE ROW LEVEL SECURITY;
