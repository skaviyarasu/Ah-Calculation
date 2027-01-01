-- atlas:import bi_dispatches.sql
-- atlas:import sm_blocks.sql
-- atlas:import sp_packs.sql
-- atlas:import mf_packs.sql

-- create "sm_units" table
CREATE TABLE "sm_units" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "number" text NOT NULL,
  "serial" text NULL,
  "pack_model_id" uuid NOT NULL,
  "stage" text NOT NULL,
  "status" text NOT NULL DEFAULT 'in_stock',
  "mf_pack_id" uuid NULL,
  "reserved" boolean NOT NULL DEFAULT false,
  "block_id" uuid NULL,
  "created_by" uuid NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "packed_at" timestamptz NULL,
  "ended_at" timestamptz NULL,
  "ended_by" uuid NULL,
  "removed_reason" text NULL,
  "freed_by" uuid NULL,
  "freed_reason" text NULL,
  "dispatch_id" uuid NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "sm_units_number_key" UNIQUE ("number"),
  CONSTRAINT "sm_units_mf_pack_id_key" UNIQUE ("mf_pack_id"),
  CONSTRAINT "sm_units_pack_model_id_fkey" FOREIGN KEY ("pack_model_id") REFERENCES "sp_packs" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sm_units_mf_pack_id_fkey" FOREIGN KEY ("mf_pack_id") REFERENCES "mf_packs" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sm_units_block_id_fkey" FOREIGN KEY ("block_id") REFERENCES "sm_blocks" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sm_units_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sm_units_ended_by_fkey" FOREIGN KEY ("ended_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sm_units_freed_by_fkey" FOREIGN KEY ("freed_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sm_units_dispatch_id_fkey" FOREIGN KEY ("dispatch_id") REFERENCES "bi_dispatches" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sm_units_stage_check" CHECK (stage = ANY (ARRAY['before_packing'::text, 'finished'::text])),
  CONSTRAINT "sm_units_status_check" CHECK (status = ANY (ARRAY['in_stock'::text, 'dispatched'::text, 'removed'::text])),
  CONSTRAINT "sm_units_serial_check" CHECK ((length(btrim(serial)) >= 1) AND (length(serial) <= 60)),
  CONSTRAINT "sm_units_removed_check" CHECK ((status = 'removed'::text) = (removed_reason IS NOT NULL)),
  CONSTRAINT "sm_units_reason_check" CHECK ((length(removed_reason) <= 500) AND (length(freed_reason) <= 500)),
  CONSTRAINT "sm_units_one_hold_check" CHECK (NOT (reserved AND (block_id IS NOT NULL)))
);
-- create index "sm_units_stock_idx" to table: "sm_units"
CREATE INDEX "sm_units_stock_idx" ON "sm_units" ("pack_model_id", "stage") WHERE (status = 'in_stock'::text);
-- create index "sm_units_block_id_idx" to table: "sm_units"
CREATE INDEX "sm_units_block_id_idx" ON "sm_units" ("block_id");
-- create index "sm_units_dispatch_id_idx" to table: "sm_units"
CREATE INDEX "sm_units_dispatch_id_idx" ON "sm_units" ("dispatch_id");
-- create index "sm_units_serial_key" to table: "sm_units"
CREATE UNIQUE INDEX "sm_units_serial_key" ON "sm_units" ((upper(serial))) WHERE (status <> 'removed'::text);
-- set comment to table: "sm_units"
COMMENT ON TABLE "sm_units" IS 'Supermarket: one row per battery, before packing (passed the ageing test) or finished (packed). Loaded by hand (number SM-NNNNN, optional serial) or entered from the pack line (mf_pack_id, the pack number). reserved = made for the customer of its work order; block_id = held by a salesperson''s block. Written only by the sm_ functions.';
-- enable row-level security for "sm_units" table
ALTER TABLE "sm_units" ENABLE ROW LEVEL SECURITY;
