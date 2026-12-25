-- atlas:import sp_leads.sql
-- atlas:import sp_price_lists.sql
-- atlas:import sp_warranties.sql

-- create "sp_orders" table
CREATE TABLE "sp_orders" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "lead_id" uuid NOT NULL,
  "owner_id" uuid NOT NULL,
  "order_date" date NOT NULL,
  "value_excl_gst" numeric(14,2) NOT NULL,
  "list_value" numeric(14,2) NULL,
  "kwh" numeric(14,5) NOT NULL,
  "is_repeat" boolean NOT NULL DEFAULT false,
  "note" text NULL,
  "delivered_on" date NULL,
  "paid_on" date NULL,
  "validation" text NOT NULL DEFAULT 'pending',
  "validation_note" text NULL,
  "validated_by" uuid NULL,
  "validated_at" timestamptz NULL,
  "created_by" uuid NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "price_list_id" uuid NULL,
  "warranty_id" uuid NULL,
  "warranty_name" text NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_orders_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "sp_leads" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_orders_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_orders_validated_by_fkey" FOREIGN KEY ("validated_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_orders_price_list_id_fkey" FOREIGN KEY ("price_list_id") REFERENCES "sp_price_lists" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_orders_warranty_id_fkey" FOREIGN KEY ("warranty_id") REFERENCES "sp_warranties" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_orders_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_orders_value_excl_gst_check" CHECK (value_excl_gst > (0)::numeric),
  CONSTRAINT "sp_orders_kwh_check" CHECK (kwh > (0)::numeric),
  CONSTRAINT "sp_orders_note_check" CHECK (length(note) <= 500),
  CONSTRAINT "sp_orders_validation_check" CHECK (validation = ANY (ARRAY['pending'::text, 'validated'::text, 'discuss'::text])),
  CONSTRAINT "sp_orders_validation_note_check" CHECK (((validation <> 'discuss'::text) OR ((validation_note IS NOT NULL) AND (length(btrim(validation_note)) >= 1))) AND ((validation_note IS NULL) OR (length(validation_note) <= 500))),
  CONSTRAINT "sp_orders_dates_check" CHECK (((delivered_on IS NULL) OR (delivered_on >= order_date)) AND ((paid_on IS NULL) OR (paid_on >= order_date)))
);
CREATE INDEX "sp_orders_lead_id_idx" ON "sp_orders" ("lead_id");
CREATE INDEX "sp_orders_owner_id_order_date_idx" ON "sp_orders" ("owner_id", "order_date");
CREATE INDEX "sp_orders_validation_idx" ON "sp_orders" ("validation");
CREATE UNIQUE INDEX "sp_orders_price_list_id_idx" ON "sp_orders" ("price_list_id") WHERE (price_list_id IS NOT NULL);
CREATE INDEX "sp_orders_warranty_id_idx" ON "sp_orders" ("warranty_id");
COMMENT ON TABLE "sp_orders" IS 'An order won on a lead: owner = the lead''s salesperson when placed (gets the credit), order value before GST as agreed (never blocked), price-list value and kWh worked out when placed at the warranty''s price per Wh, repeat when the lead had an earlier order; the price list it was placed from (one order per price list) and the warranty (KAN-232, KAN-233); delivered and paid dates; the admin validates the value afterwards (pending / validated / discuss with a note) (KAN-145).';
-- enable row-level security for "sp_orders" table
ALTER TABLE "sp_orders" ENABLE ROW LEVEL SECURITY;
