-- create "service_stages" table
CREATE TABLE "service_stages" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "sort_order" integer NOT NULL DEFAULT 0,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id")
);
-- create index "service_stages_name_idx" to table: "service_stages"
CREATE UNIQUE INDEX "service_stages_name_idx" ON "service_stages" ((lower(name)));
-- enable row-level security for "service_stages" table
ALTER TABLE "service_stages" ENABLE ROW LEVEL SECURITY;
