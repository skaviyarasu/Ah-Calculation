-- atlas:import inventory_items.sql
-- atlas:import inventory_transactions.sql

-- create "inventory_cost_layers" table
CREATE TABLE "inventory_cost_layers" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "item_id" uuid NULL,
  "purchase_transaction_id" uuid NULL,
  "quantity" integer NOT NULL,
  "unit_cost" numeric NOT NULL,
  "remaining_quantity" integer NOT NULL,
  "purchase_date" timestamptz NOT NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "inventory_cost_layers_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "inventory_cost_layers_purchase_transaction_id_fkey" FOREIGN KEY ("purchase_transaction_id") REFERENCES "inventory_transactions" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "inventory_cost_layers_quantity_check" CHECK (quantity > 0),
  CONSTRAINT "inventory_cost_layers_remaining_quantity_check" CHECK (remaining_quantity >= 0),
  CONSTRAINT "inventory_cost_layers_unit_cost_check" CHECK (unit_cost >= (0)::numeric)
);
-- create index "idx_inventory_cost_layers_item_id" to table: "inventory_cost_layers"
CREATE INDEX "idx_inventory_cost_layers_item_id" ON "inventory_cost_layers" ("item_id");
-- create index "idx_inventory_cost_layers_purchase_date" to table: "inventory_cost_layers"
CREATE INDEX "idx_inventory_cost_layers_purchase_date" ON "inventory_cost_layers" ("purchase_date");
-- set comment to table: "inventory_cost_layers"
COMMENT ON TABLE "inventory_cost_layers" IS 'Tracks cost layers for FIFO/LIFO cost allocation methods';
-- enable row-level security for "inventory_cost_layers" table
ALTER TABLE "inventory_cost_layers" ENABLE ROW LEVEL SECURITY;
