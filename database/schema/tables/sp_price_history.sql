-- atlas:import sp_dealers.sql
-- atlas:import sp_packs.sql

-- create "sp_price_history" table
CREATE TABLE "sp_price_history" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "dealer_id" uuid NOT NULL,
  "pack_id" uuid NOT NULL,
  "old_price" numeric(14,2) NULL,
  "new_price" numeric(14,2) NULL,
  "changed_by" uuid NULL,
  "changed_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_price_history_dealer_id_fkey" FOREIGN KEY ("dealer_id") REFERENCES "sp_dealers" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_price_history_pack_id_fkey" FOREIGN KEY ("pack_id") REFERENCES "sp_packs" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_price_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL
);
-- create index
CREATE INDEX "sp_price_history_dealer_idx" ON "sp_price_history" ("dealer_id", "changed_at");
COMMENT ON TABLE "sp_price_history" IS 'Every dealer price change (old and new price; null = no price), written by a trigger (KAN-139).';
-- enable row-level security for "sp_price_history" table
ALTER TABLE "sp_price_history" ENABLE ROW LEVEL SECURITY;
