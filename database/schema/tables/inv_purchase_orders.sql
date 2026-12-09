-- atlas:import contacts.sql

-- create "inv_purchase_orders" table
CREATE TABLE "inv_purchase_orders" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "po_number" text NOT NULL,
  "po_date" date NOT NULL DEFAULT CURRENT_DATE,
  "expected_date" date NULL,
  "vendor_id" uuid NULL,
  "status" text NULL DEFAULT 'draft',
  "subtotal" numeric NULL DEFAULT 0,
  "tax_amount" numeric NULL DEFAULT 0,
  "discount_amount" numeric NULL DEFAULT 0,
  "total_amount" numeric NOT NULL DEFAULT 0,
  "notes" text NULL,
  "terms_and_conditions" text NULL,
  "created_by" uuid NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  "updated_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "inv_purchase_orders_po_number_key" UNIQUE ("po_number"),
  CONSTRAINT "inv_purchase_orders_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "inv_purchase_orders_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "contacts" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "inv_purchase_orders_status_check" CHECK (status = ANY (ARRAY['draft'::text, 'sent'::text, 'acknowledged'::text, 'received'::text, 'cancelled'::text]))
);
-- create index "idx_inv_purchase_orders_status" to table: "inv_purchase_orders"
CREATE INDEX "idx_inv_purchase_orders_status" ON "inv_purchase_orders" ("status");
-- create index "idx_inv_purchase_orders_vendor" to table: "inv_purchase_orders"
CREATE INDEX "idx_inv_purchase_orders_vendor" ON "inv_purchase_orders" ("vendor_id");
-- set comment to table: "inv_purchase_orders"
COMMENT ON TABLE "inv_purchase_orders" IS 'Stores purchase orders from vendors';
-- enable row-level security for "inv_purchase_orders" table
ALTER TABLE "inv_purchase_orders" ENABLE ROW LEVEL SECURITY;
