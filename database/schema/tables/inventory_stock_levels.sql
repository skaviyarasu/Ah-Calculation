-- atlas:import inventory_items.sql
-- atlas:import inventory_locations.sql

-- create "inventory_stock_levels" table
CREATE TABLE "inventory_stock_levels" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "item_id" uuid NOT NULL,
  "location_id" uuid NOT NULL,
  "quantity" numeric NULL DEFAULT 0,
  "min_stock_level" numeric NULL DEFAULT 0,
  "max_stock_level" numeric NULL,
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "inventory_stock_levels_item_id_location_id_key" UNIQUE ("item_id", "location_id"),
  CONSTRAINT "inventory_stock_levels_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "inventory_stock_levels_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "inventory_locations" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT
);
-- create index "inventory_stock_levels_item_idx" to table: "inventory_stock_levels"
CREATE INDEX "inventory_stock_levels_item_idx" ON "inventory_stock_levels" ("item_id");
-- create index "inventory_stock_levels_location_idx" to table: "inventory_stock_levels"
CREATE INDEX "inventory_stock_levels_location_idx" ON "inventory_stock_levels" ("location_id");
-- enable row-level security for "inventory_stock_levels" table
ALTER TABLE "inventory_stock_levels" ENABLE ROW LEVEL SECURITY;
