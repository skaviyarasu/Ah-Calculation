-- atlas:import goods_receipts.sql
-- atlas:import inv_purchase_order_items.sql
-- atlas:import inventory_items.sql

-- create "goods_receipt_items" table
CREATE TABLE "goods_receipt_items" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "goods_receipt_id" uuid NOT NULL,
  "purchase_order_item_id" uuid NULL,
  "item_id" uuid NOT NULL,
  "quantity" numeric NOT NULL,
  "unit_price" numeric NULL,
  "batch_code" text NULL,
  "expiry_date" date NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "goods_receipt_items_goods_receipt_id_fkey" FOREIGN KEY ("goods_receipt_id") REFERENCES "goods_receipts" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "goods_receipt_items_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "goods_receipt_items_purchase_order_item_id_fkey" FOREIGN KEY ("purchase_order_item_id") REFERENCES "inv_purchase_order_items" ("id") ON UPDATE NO ACTION ON DELETE SET NULL
);
-- create index "goods_receipt_items_receipt_idx" to table: "goods_receipt_items"
CREATE INDEX "goods_receipt_items_receipt_idx" ON "goods_receipt_items" ("goods_receipt_id");
-- enable row-level security for "goods_receipt_items" table
ALTER TABLE "goods_receipt_items" ENABLE ROW LEVEL SECURITY;
