-- create "mf_work_orders" table
CREATE TABLE "mf_work_orders" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "number" text NOT NULL,
  "kind" text NOT NULL,
  "customer_name" text NULL,
  "customer_phone" text NULL,
  "promised_on" date NOT NULL,
  "original_promised_on" date NOT NULL,
  "note" text NULL,
  "status" text NOT NULL DEFAULT 'open',
  "cancel_reason" text NULL,
  "brand" text NOT NULL DEFAULT 'Genie',
  "selling_entity" text NOT NULL DEFAULT 'Duriyam',
  "created_by" uuid NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "done_at" timestamptz NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "mf_work_orders_number_key" UNIQUE ("number"),
  CONSTRAINT "mf_work_orders_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "mf_work_orders_kind_check" CHECK (kind = ANY (ARRAY['customer'::text, 'stock'::text])),
  CONSTRAINT "mf_work_orders_customer_name_check" CHECK ((length(btrim(customer_name)) >= 1) AND (length(customer_name) <= 120)),
  CONSTRAINT "mf_work_orders_customer_check" CHECK ((kind <> 'customer'::text) OR (customer_name IS NOT NULL)),
  CONSTRAINT "mf_work_orders_customer_phone_check" CHECK (customer_phone ~ '^\+?[0-9]{7,15}$'::text),
  CONSTRAINT "mf_work_orders_note_check" CHECK (length(note) <= 1000),
  CONSTRAINT "mf_work_orders_status_check" CHECK (status = ANY (ARRAY['open'::text, 'done'::text, 'cancelled'::text])),
  CONSTRAINT "mf_work_orders_cancel_check" CHECK ((status = 'cancelled'::text) = (cancel_reason IS NOT NULL)),
  CONSTRAINT "mf_work_orders_cancel_reason_check" CHECK ((length(btrim(cancel_reason)) >= 1) AND (length(cancel_reason) <= 500)),
  CONSTRAINT "mf_work_orders_done_check" CHECK ((status = 'done'::text) = (done_at IS NOT NULL))
);
-- set comment to table: "mf_work_orders"
COMMENT ON TABLE "mf_work_orders" IS 'Production work orders: customer (name, phone) or stock, promised delivery date (original_promised_on kept for on-time), note; one pack per battery on its lines. Number WO-YYYY-NNNN. Open, done (every pack packed) or cancelled with a reason (KAN-231).';
-- enable row-level security for "mf_work_orders" table
ALTER TABLE "mf_work_orders" ENABLE ROW LEVEL SECURITY;
