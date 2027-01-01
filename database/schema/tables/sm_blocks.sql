-- atlas:import contacts.sql

-- create "sm_blocks" table
CREATE TABLE "sm_blocks" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "number" text NOT NULL,
  "customer_name" text NOT NULL,
  "note" text NULL,
  "status" text NOT NULL DEFAULT 'blocked',
  "expires_at" timestamptz NOT NULL,
  "blocked_by" uuid NOT NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "confirmed_at" timestamptz NULL,
  "ended_at" timestamptz NULL,
  "ended_by" uuid NULL,
  "end_reason" text NULL,
  "contact_id" uuid NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "sm_blocks_number_key" UNIQUE ("number"),
  CONSTRAINT "sm_blocks_blocked_by_fkey" FOREIGN KEY ("blocked_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sm_blocks_ended_by_fkey" FOREIGN KEY ("ended_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sm_blocks_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sm_blocks_customer_name_check" CHECK ((length(btrim(customer_name)) >= 1) AND (length(customer_name) <= 120)),
  CONSTRAINT "sm_blocks_note_check" CHECK (length(note) <= 500),
  CONSTRAINT "sm_blocks_end_reason_check" CHECK (length(end_reason) <= 500),
  CONSTRAINT "sm_blocks_status_check" CHECK (status = ANY (ARRAY['blocked'::text, 'confirmed'::text, 'released'::text, 'dispatched'::text]))
);
-- create index "sm_blocks_status_idx" to table: "sm_blocks"
CREATE INDEX "sm_blocks_status_idx" ON "sm_blocks" ("status");
-- set comment to table: "sm_blocks"
COMMENT ON TABLE "sm_blocks" IS 'Supermarket: stock a salesperson holds for a dealer or customer. blocked = until expires_at (1 hour), then the stock is free again; confirmed = order confirmed, kept until dispatched or released. Number BL-YYYY-NNNN. Written only by the sm_ functions.';
-- enable row-level security for "sm_blocks" table
ALTER TABLE "sm_blocks" ENABLE ROW LEVEL SECURITY;
