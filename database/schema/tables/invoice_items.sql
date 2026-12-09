-- atlas:import inventory_items.sql
-- atlas:import invoices.sql

-- create "invoice_items" table
CREATE TABLE "invoice_items" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "invoice_id" uuid NULL,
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
  CONSTRAINT "invoice_items_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "invoice_items_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT
);
-- create index "idx_invoice_items_invoice" to table: "invoice_items"
CREATE INDEX "idx_invoice_items_invoice" ON "invoice_items" ("invoice_id");
-- enable row-level security for "invoice_items" table
ALTER TABLE "invoice_items" ENABLE ROW LEVEL SECURITY;
