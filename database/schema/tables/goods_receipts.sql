-- atlas:import branches.sql
-- atlas:import inv_purchase_orders.sql
-- atlas:import inventory_locations.sql

-- create "goods_receipts" table
CREATE TABLE "goods_receipts" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "purchase_order_id" uuid NULL,
  "branch_id" uuid NULL,
  "location_id" uuid NULL,
  "receipt_number" text NULL,
  "reference_number" text NULL,
  "received_date" date NOT NULL DEFAULT CURRENT_DATE,
  "notes" text NULL,
  "created_by" uuid NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "goods_receipts_receipt_number_key" UNIQUE ("receipt_number"),
  CONSTRAINT "goods_receipts_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "goods_receipts_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "goods_receipts_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "inventory_locations" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "goods_receipts_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "inv_purchase_orders" ("id") ON UPDATE NO ACTION ON DELETE SET NULL
);
-- enable row-level security for "goods_receipts" table
ALTER TABLE "goods_receipts" ENABLE ROW LEVEL SECURITY;
