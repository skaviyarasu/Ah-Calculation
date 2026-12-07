-- atlas:import estimates.sql
-- atlas:import inventory_items.sql

-- create "estimate_items" table
CREATE TABLE "estimate_items" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "estimate_id" uuid NULL,
  "item_id" uuid NULL,
  "description" text NULL,
  "quantity" numeric NOT NULL DEFAULT 1,
  "unit_price" numeric NOT NULL,
  "discount_percent" numeric NULL DEFAULT 0,
  "tax_rate" numeric NULL DEFAULT 0,
  "tax_amount" numeric NULL DEFAULT 0,
  "line_total" numeric NULL GENERATED ALWAYS AS (((quantity * unit_price) * ((1)::numeric - (discount_percent / (100)::numeric))) + tax_amount) STORED,
  "created_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "estimate_items_estimate_id_fkey" FOREIGN KEY ("estimate_id") REFERENCES "estimates" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "estimate_items_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT
);
-- create index "idx_estimate_items_estimate" to table: "estimate_items"
CREATE INDEX "idx_estimate_items_estimate" ON "estimate_items" ("estimate_id");
-- enable row-level security for "estimate_items" table
ALTER TABLE "estimate_items" ENABLE ROW LEVEL SECURITY;
