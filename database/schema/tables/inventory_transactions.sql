-- atlas:import branches.sql
-- atlas:import goods_receipts.sql
-- atlas:import inv_purchase_orders.sql
-- atlas:import inventory_items.sql
-- atlas:import inventory_locations.sql

-- create "inventory_transactions" table
CREATE TABLE "inventory_transactions" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "item_id" uuid NULL,
  "transaction_type" text NOT NULL,
  "quantity" integer NOT NULL,
  "unit_price" numeric NULL,
  "reference_number" text NULL,
  "reference_type" text NULL,
  "notes" text NULL,
  "created_by" uuid NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  "branch_id" uuid NULL,
  "location_id" uuid NULL,
  "target_location_id" uuid NULL,
  "purchase_order_id" uuid NULL,
  "goods_receipt_id" uuid NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "inventory_transactions_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "inventory_transactions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "inventory_transactions_goods_receipt_id_fkey" FOREIGN KEY ("goods_receipt_id") REFERENCES "goods_receipts" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "inventory_transactions_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "inventory_transactions_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "inventory_locations" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "inventory_transactions_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "inv_purchase_orders" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "inventory_transactions_target_location_id_fkey" FOREIGN KEY ("target_location_id") REFERENCES "inventory_locations" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "inventory_transactions_reference_type_check" CHECK (reference_type = ANY (ARRAY['purchase_order'::text, 'goods_receipt'::text, 'job_card'::text, 'sale'::text, 'adjustment'::text, 'transfer'::text])),
  CONSTRAINT "inventory_transactions_transaction_type_check" CHECK (transaction_type = ANY (ARRAY['in'::text, 'out'::text, 'adjustment'::text, 'transfer'::text]))
);
-- create index "idx_inventory_transactions_created_at" to table: "inventory_transactions"
CREATE INDEX "idx_inventory_transactions_created_at" ON "inventory_transactions" ("created_at");
-- create index "idx_inventory_transactions_item_id" to table: "inventory_transactions"
CREATE INDEX "idx_inventory_transactions_item_id" ON "inventory_transactions" ("item_id");
-- create index "idx_inventory_transactions_type" to table: "inventory_transactions"
CREATE INDEX "idx_inventory_transactions_type" ON "inventory_transactions" ("transaction_type");
-- create index "inventory_transactions_branch_idx" to table: "inventory_transactions"
CREATE INDEX "inventory_transactions_branch_idx" ON "inventory_transactions" ("branch_id");
-- create index "inventory_transactions_location_idx" to table: "inventory_transactions"
CREATE INDEX "inventory_transactions_location_idx" ON "inventory_transactions" ("location_id");
-- set comment to table: "inventory_transactions"
COMMENT ON TABLE "inventory_transactions" IS 'Tracks all inventory movements (in, out, adjustments)';
-- enable row-level security for "inventory_transactions" table
ALTER TABLE "inventory_transactions" ENABLE ROW LEVEL SECURITY;
