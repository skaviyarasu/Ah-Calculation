-- atlas:import sp_dealers.sql
-- atlas:import sp_packs.sql

-- create "sp_dealer_prices" table
CREATE TABLE "sp_dealer_prices" (
  "dealer_id" uuid NOT NULL,
  "pack_id" uuid NOT NULL,
  "price" numeric(14,2) NOT NULL,
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_by" uuid NULL DEFAULT auth.uid(),
  PRIMARY KEY ("dealer_id", "pack_id"),
  CONSTRAINT "sp_dealer_prices_dealer_id_fkey" FOREIGN KEY ("dealer_id") REFERENCES "sp_dealers" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_dealer_prices_pack_id_fkey" FOREIGN KEY ("pack_id") REFERENCES "sp_packs" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_dealer_prices_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_dealer_prices_price_check" CHECK (price >= (0)::numeric)
);
-- create index
CREATE INDEX "sp_dealer_prices_pack_idx" ON "sp_dealer_prices" ("pack_id");
COMMENT ON TABLE "sp_dealer_prices" IS 'Price of a pack for a dealer, before GST, set by the admin (KAN-139).';
-- enable row-level security for "sp_dealer_prices" table
ALTER TABLE "sp_dealer_prices" ENABLE ROW LEVEL SECURITY;
