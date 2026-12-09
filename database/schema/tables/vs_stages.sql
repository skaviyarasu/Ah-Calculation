-- create "vs_stages" table
CREATE TABLE "vs_stages" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "sort_order" integer NOT NULL DEFAULT 0,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id")
);
-- create index "vs_stages_name_idx" to table: "vs_stages"
CREATE UNIQUE INDEX "vs_stages_name_idx" ON "vs_stages" ((lower(name)));
-- enable row-level security for "vs_stages" table
ALTER TABLE "vs_stages" ENABLE ROW LEVEL SECURITY;
