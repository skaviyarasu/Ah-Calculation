-- create "sp_dealers" table
CREATE TABLE "sp_dealers" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "city" text NULL,
  "phone" text NULL,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_dealers_name_check" CHECK (btrim(name) <> ''::text)
);
-- create index
CREATE UNIQUE INDEX "sp_dealers_name_idx" ON "sp_dealers" ((lower(btrim(name))));
COMMENT ON TABLE "sp_dealers" IS 'Dealers; each has its own price list (KAN-139).';
-- enable row-level security for "sp_dealers" table
ALTER TABLE "sp_dealers" ENABLE ROW LEVEL SECURITY;
