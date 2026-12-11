-- create "vs_waiting_reasons" table
CREATE TABLE "vs_waiting_reasons" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "sort_order" integer NOT NULL DEFAULT 0,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_waiting_reasons_name_check" CHECK (btrim(name) <> ''::text)
);
-- create index "vs_waiting_reasons_name_idx" to table: "vs_waiting_reasons"
CREATE UNIQUE INDEX "vs_waiting_reasons_name_idx" ON "vs_waiting_reasons" ((lower(name)));
-- set comment to table: "vs_waiting_reasons"
COMMENT ON TABLE "vs_waiting_reasons" IS 'Why an open job card is waiting, when it is not obvious from spares, vendor or customer decision (KAN-92).';
-- enable row-level security for "vs_waiting_reasons" table
ALTER TABLE "vs_waiting_reasons" ENABLE ROW LEVEL SECURITY;
