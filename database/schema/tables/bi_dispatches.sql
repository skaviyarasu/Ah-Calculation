-- atlas:import sm_blocks.sql
-- atlas:import mf_work_orders.sql
-- atlas:import contacts.sql

-- create "bi_dispatches" table
CREATE TABLE "bi_dispatches" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "number" text NOT NULL,
  "block_id" uuid NULL,
  "work_order_id" uuid NULL,
  "customer_name" text NOT NULL,
  "contact_id" uuid NULL,
  "dispatched_at" timestamptz NOT NULL DEFAULT now(),
  "dispatched_by" uuid NULL DEFAULT auth.uid(),
  "invoice_no" text NULL,
  "invoice_date" date NULL,
  "billed_at" timestamptz NULL,
  "billed_by" uuid NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "bi_dispatches_number_key" UNIQUE ("number"),
  CONSTRAINT "bi_dispatches_block_id_fkey" FOREIGN KEY ("block_id") REFERENCES "sm_blocks" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "bi_dispatches_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "mf_work_orders" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "bi_dispatches_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "bi_dispatches_dispatched_by_fkey" FOREIGN KEY ("dispatched_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "bi_dispatches_billed_by_fkey" FOREIGN KEY ("billed_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "bi_dispatches_source_check" CHECK ((block_id IS NULL) <> (work_order_id IS NULL)),
  CONSTRAINT "bi_dispatches_invoice_no_check" CHECK ((length(btrim(invoice_no)) >= 1) AND (length(invoice_no) <= 40)),
  CONSTRAINT "bi_dispatches_billed_check" CHECK (((invoice_no IS NULL) = (invoice_date IS NULL)) AND ((invoice_no IS NULL) = (billed_at IS NULL)))
);
-- create index "bi_dispatches_block_id_idx" to table: "bi_dispatches"
CREATE INDEX "bi_dispatches_block_id_idx" ON "bi_dispatches" ("block_id");
-- create index "bi_dispatches_to_bill_idx" to table: "bi_dispatches"
CREATE INDEX "bi_dispatches_to_bill_idx" ON "bi_dispatches" ("dispatched_at") WHERE (billed_at IS NULL);
-- set comment to table: "bi_dispatches"
COMMENT ON TABLE "bi_dispatches" IS 'Billing: batteries that left together for one customer, from a supermarket order (block_id) or a customer work order (work_order_id). Number DS-YYYY-NNNN. To bill until the number and date of the invoice made in Busy are filled in. Read and written only by functions.';
-- enable row-level security for "bi_dispatches" table
ALTER TABLE "bi_dispatches" ENABLE ROW LEVEL SECURITY;
