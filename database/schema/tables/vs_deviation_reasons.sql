-- create "vs_deviation_reasons" table
CREATE TABLE "vs_deviation_reasons" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "sort_order" integer NOT NULL DEFAULT 0,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_deviation_reasons_name_check" CHECK (btrim(name) <> ''::text)
);
-- create index "vs_deviation_reasons_name_idx" to table: "vs_deviation_reasons"
CREATE UNIQUE INDEX "vs_deviation_reasons_name_idx" ON "vs_deviation_reasons" ((lower(name)));
-- set comment to table: "vs_deviation_reasons"
COMMENT ON TABLE "vs_deviation_reasons" IS 'Reasons offered when explaining a deviation from the planned time, and when raising an andon call.';
-- enable row-level security for "vs_deviation_reasons" table
ALTER TABLE "vs_deviation_reasons" ENABLE ROW LEVEL SECURITY;
