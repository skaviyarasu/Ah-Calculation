-- atlas:import sm_units.sql
-- atlas:import contacts.sql

-- create "dl_sales" table
CREATE TABLE "dl_sales" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "unit_id" uuid NOT NULL,
  "contact_id" uuid NOT NULL,
  "customer_name" text NOT NULL,
  "customer_phone" text NOT NULL,
  "customer_address" text NOT NULL,
  "vehicle" text NULL,
  "sold_on" date NOT NULL,
  "warranty_months" integer NOT NULL,
  "warranty_until" date NOT NULL,
  "replacement_until" date NULL,
  "card_path" text NULL,
  "next_follow_up" date NULL,
  "created_by" uuid NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "cancelled_at" timestamptz NULL,
  "cancelled_by" uuid NULL,
  "cancel_reason" text NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "dl_sales_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "sm_units" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "dl_sales_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "dl_sales_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "dl_sales_cancelled_by_fkey" FOREIGN KEY ("cancelled_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "dl_sales_customer_name_check" CHECK ((length(btrim(customer_name)) >= 1) AND (length(customer_name) <= 120)),
  CONSTRAINT "dl_sales_customer_phone_check" CHECK (customer_phone ~ '^\+?[0-9]{10,15}$'::text),
  CONSTRAINT "dl_sales_customer_address_check" CHECK ((length(btrim(customer_address)) >= 1) AND (length(customer_address) <= 300)),
  CONSTRAINT "dl_sales_vehicle_check" CHECK (length(vehicle) <= 80),
  CONSTRAINT "dl_sales_warranty_check" CHECK ((warranty_until > sold_on) AND (replacement_until <= warranty_until)),
  CONSTRAINT "dl_sales_cancel_check" CHECK (((cancelled_at IS NULL) = (cancel_reason IS NULL)) AND (length(cancel_reason) <= 500))
);
-- create index "dl_sales_unit_id_key" to table: "dl_sales"
CREATE UNIQUE INDEX "dl_sales_unit_id_key" ON "dl_sales" ("unit_id") WHERE (cancelled_at IS NULL);
-- create index "dl_sales_contact_id_idx" to table: "dl_sales"
CREATE INDEX "dl_sales_contact_id_idx" ON "dl_sales" ("contact_id");
-- set comment to table: "dl_sales"
COMMENT ON TABLE "dl_sales" IS 'Dealers: a battery the dealer sold to a customer, with the photo of the signed warranty card (bucket dealer-warranty-cards). The warranty runs warranty_months from sold_on: replacement until replacement_until (null = none), then service. card_path null = an older sale without the card. next_follow_up = when the dealer contacts the customer next, every 3 months until the warranty ends (null = no more). One sale per battery; a wrong one is cancelled with a reason by the sales admin. Read and written only by the dl_ functions.';
-- enable row-level security for "dl_sales" table
ALTER TABLE "dl_sales" ENABLE ROW LEVEL SECURITY;
