-- atlas:import bills.sql
-- atlas:import inventory_items.sql

-- create "bill_items" table
CREATE TABLE "bill_items" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "bill_id" uuid NULL,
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
  CONSTRAINT "bill_items_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "bills" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "bill_items_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT
);
-- enable row-level security for "bill_items" table
ALTER TABLE "bill_items" ENABLE ROW LEVEL SECURITY;
