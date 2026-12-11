-- create "vs_vendors" table
CREATE TABLE "vs_vendors" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "contact_name" text NULL,
  "phone" text NULL,
  "usual_days" integer NULL,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_vendors_name_check" CHECK (btrim(name) <> ''::text),
  CONSTRAINT "vs_vendors_usual_days_check" CHECK ((usual_days IS NULL) OR (usual_days > 0))
);
-- create index "vs_vendors_name_idx" to table: "vs_vendors"
CREATE UNIQUE INDEX "vs_vendors_name_idx" ON "vs_vendors" ((lower(name)));
-- set comment to table: "vs_vendors"
COMMENT ON TABLE "vs_vendors" IS 'Outside vendors that take outsourced service work (KAN-92).';
-- enable row-level security for "vs_vendors" table
ALTER TABLE "vs_vendors" ENABLE ROW LEVEL SECURITY;
