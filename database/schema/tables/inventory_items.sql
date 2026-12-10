-- atlas:import tax_categories.sql

-- create "inventory_items" table
CREATE TABLE "inventory_items" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "item_code" text NOT NULL,
  "item_name" text NOT NULL,
  "description" text NULL,
  "category" text NOT NULL DEFAULT 'battery_cell',
  "unit" text NOT NULL DEFAULT 'pcs',
  "capacity_mah" numeric NULL,
  "voltage" numeric NULL,
  "manufacturer" text NULL,
  "supplier" text NULL,
  "cost_per_unit" numeric NULL,
  "selling_price" numeric NULL,
  "min_stock_level" integer NULL DEFAULT 0,
  "max_stock_level" integer NULL,
  "current_stock" integer NOT NULL DEFAULT 0,
  "location" text NULL,
  "status" text NOT NULL DEFAULT 'active',
  "notes" text NULL,
  "created_by" uuid NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  "updated_at" timestamptz NULL DEFAULT now(),
  "image_url" text NULL,
  "serial_number" text NULL,
  "cost_method" text NULL DEFAULT 'weighted_average',
  "average_cost" numeric NULL DEFAULT 0,
  "total_cost_value" numeric NULL DEFAULT 0,
  "tax_category_id" uuid NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "inventory_items_item_code_key" UNIQUE ("item_code"),
  CONSTRAINT "inventory_items_serial_number_key" UNIQUE ("serial_number"),
  CONSTRAINT "inventory_items_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "inventory_items_tax_category_id_fkey" FOREIGN KEY ("tax_category_id") REFERENCES "tax_categories" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "inventory_items_category_check" CHECK (category = ANY (ARRAY['battery_cell'::text, 'component'::text, 'accessory'::text])),
  CONSTRAINT "inventory_items_cost_method_check" CHECK (cost_method = ANY (ARRAY['fifo'::text, 'lifo'::text, 'weighted_average'::text])),
  CONSTRAINT "inventory_items_status_check" CHECK (status = ANY (ARRAY['active'::text, 'discontinued'::text, 'obsolete'::text])),
  CONSTRAINT "inventory_items_unit_check" CHECK (unit = ANY (ARRAY['pcs'::text, 'set'::text, 'pair'::text, 'kg'::text, 'g'::text, 'm'::text, 'l'::text, 'ml'::text]))
);
-- create index "idx_inventory_items_category" to table: "inventory_items"
CREATE INDEX "idx_inventory_items_category" ON "inventory_items" ("category");
-- create index "idx_inventory_items_item_code" to table: "inventory_items"
CREATE INDEX "idx_inventory_items_item_code" ON "inventory_items" ("item_code");
-- create index "idx_inventory_items_serial_number" to table: "inventory_items"
CREATE INDEX "idx_inventory_items_serial_number" ON "inventory_items" ("serial_number");
-- create index "idx_inventory_items_status" to table: "inventory_items"
CREATE INDEX "idx_inventory_items_status" ON "inventory_items" ("status");
-- set comment to table: "inventory_items"
COMMENT ON TABLE "inventory_items" IS 'Stores inventory items including battery cells and components';
-- set comment to column: "image_url" on table: "inventory_items"
COMMENT ON COLUMN "inventory_items"."image_url" IS 'URL to item image stored in Supabase Storage';
-- set comment to column: "serial_number" on table: "inventory_items"
COMMENT ON COLUMN "inventory_items"."serial_number" IS 'Unique serial number for 5S tracking (format: INV-YYYYMMDD-XXXX)';
-- enable row-level security for "inventory_items" table
ALTER TABLE "inventory_items" ENABLE ROW LEVEL SECURITY;
