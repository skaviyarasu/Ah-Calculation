-- atlas:import inv_purchase_orders.sql
-- atlas:import inventory_items.sql

-- create "inv_purchase_order_items" table
CREATE TABLE "inv_purchase_order_items" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "po_id" uuid NULL,
  "item_id" uuid NULL,
  "description" text NULL,
  "quantity" numeric NOT NULL DEFAULT 1,
  "unit_price" numeric NOT NULL,
  "discount_percent" numeric NULL DEFAULT 0,
  "tax_rate" numeric NULL DEFAULT 0,
  "tax_amount" numeric NULL DEFAULT 0,
  "line_total" numeric NULL GENERATED ALWAYS AS (((quantity * unit_price) * ((1)::numeric - (discount_percent / (100)::numeric))) + tax_amount) STORED,
  "created_at" timestamptz NULL DEFAULT now(),
  "purchase_order_id" uuid NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "inv_purchase_order_items_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "inv_purchase_order_items_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "inv_purchase_orders" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "inv_purchase_order_items_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "inv_purchase_orders" ("id") ON UPDATE NO ACTION ON DELETE CASCADE
);
-- create index "inv_purchase_order_items_po_idx" to table: "inv_purchase_order_items"
CREATE INDEX "inv_purchase_order_items_po_idx" ON "inv_purchase_order_items" ("purchase_order_id");
-- enable row-level security for "inv_purchase_order_items" table
ALTER TABLE "inv_purchase_order_items" ENABLE ROW LEVEL SECURITY;
