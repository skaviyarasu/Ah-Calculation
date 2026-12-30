-- atlas:import mf_work_orders.sql
-- atlas:import sm_blocks.sql

-- create "mf_requests" table
CREATE TABLE "mf_requests" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "number" text NOT NULL,
  "kind" text NOT NULL,
  "customer_name" text NULL,
  "customer_phone" text NULL,
  "needed_on" date NULL,
  "note" text NULL,
  "status" text NOT NULL DEFAULT 'open',
  "block_id" uuid NULL,
  "work_order_id" uuid NULL,
  "short_reason" text NULL,
  "cancel_reason" text NULL,
  "created_by" uuid NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "ended_at" timestamptz NULL,
  "ended_by" uuid NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "mf_requests_number_key" UNIQUE ("number"),
  CONSTRAINT "mf_requests_block_id_key" UNIQUE ("block_id"),
  CONSTRAINT "mf_requests_work_order_id_key" UNIQUE ("work_order_id"),
  CONSTRAINT "mf_requests_block_id_fkey" FOREIGN KEY ("block_id") REFERENCES "sm_blocks" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mf_requests_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "mf_work_orders" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mf_requests_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "mf_requests_ended_by_fkey" FOREIGN KEY ("ended_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "mf_requests_kind_check" CHECK (kind = ANY (ARRAY['customer'::text, 'stock'::text])),
  CONSTRAINT "mf_requests_customer_check" CHECK ((length(customer_name) <= 120) AND ((kind <> 'customer'::text) OR (length(btrim(customer_name)) >= 1))),
  CONSTRAINT "mf_requests_customer_phone_check" CHECK (customer_phone ~ '^\+?[0-9]{7,15}$'::text),
  CONSTRAINT "mf_requests_status_check" CHECK (status = ANY (ARRAY['open'::text, 'released'::text, 'cancelled'::text])),
  CONSTRAINT "mf_requests_released_check" CHECK ((status <> 'released'::text) OR (work_order_id IS NOT NULL)),
  CONSTRAINT "mf_requests_cancelled_check" CHECK ((status = 'cancelled'::text) = (cancel_reason IS NOT NULL)),
  CONSTRAINT "mf_requests_text_check" CHECK ((length(note) <= 1000) AND (length(short_reason) <= 500) AND (length(cancel_reason) <= 500))
);
-- set comment to table: "mf_requests"
COMMENT ON TABLE "mf_requests" IS 'Work order request WR-YYYY-NNNN: batteries still to be released to production, checked against the materials. From a confirmed supermarket order that is short (block_id) or from the planner. open (waiting for material when short), released (work_order_id; short_reason when released although material was short) or cancelled with a reason. Written only by functions.';
-- enable row-level security for "mf_requests" table
ALTER TABLE "mf_requests" ENABLE ROW LEVEL SECURITY;
