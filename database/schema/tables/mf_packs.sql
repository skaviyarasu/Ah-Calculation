-- atlas:import mf_work_order_lines.sql
-- atlas:import mf_stages.sql

-- create "mf_packs" table
CREATE TABLE "mf_packs" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "number" text NOT NULL,
  "work_order_id" uuid NOT NULL,
  "line_id" uuid NOT NULL,
  "stage_id" uuid NULL,
  "status" text NOT NULL DEFAULT 'in_line',
  "kwh" numeric(10,3) NOT NULL,
  "replaces_pack_id" uuid NULL,
  "failed_reason" text NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "done_at" timestamptz NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "mf_packs_number_key" UNIQUE ("number"),
  CONSTRAINT "mf_packs_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "mf_work_orders" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mf_packs_line_id_fkey" FOREIGN KEY ("line_id") REFERENCES "mf_work_order_lines" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mf_packs_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "mf_stages" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mf_packs_replaces_pack_id_fkey" FOREIGN KEY ("replaces_pack_id") REFERENCES "mf_packs" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mf_packs_status_check" CHECK (status = ANY (ARRAY['in_line'::text, 'dismantling'::text, 'dismantled'::text, 'done'::text, 'cancelled'::text])),
  CONSTRAINT "mf_packs_stage_check" CHECK ((status = ANY (ARRAY['in_line'::text, 'dismantling'::text])) = (stage_id IS NOT NULL)),
  CONSTRAINT "mf_packs_done_check" CHECK ((status = 'done'::text) = (done_at IS NOT NULL)),
  CONSTRAINT "mf_packs_kwh_check" CHECK (kwh > (0)::numeric),
  CONSTRAINT "mf_packs_failed_reason_check" CHECK ((length(btrim(failed_reason)) >= 1) AND (length(failed_reason) <= 500))
);
-- create index "mf_packs_work_order_id_idx" to table: "mf_packs"
CREATE INDEX "mf_packs_work_order_id_idx" ON "mf_packs" ("work_order_id");
-- create index "mf_packs_stage_id_idx" to table: "mf_packs"
CREATE INDEX "mf_packs_stage_id_idx" ON "mf_packs" ("stage_id");
-- set comment to table: "mf_packs"
COMMENT ON TABLE "mf_packs" IS 'One pack (job card) per battery of a work order, number = work order number + 2-digit pack number; stage it waits at or works at; in line, dismantling (failed ageing, replaced by a new pack), dismantled, done (packed) or cancelled (KAN-231).';
-- enable row-level security for "mf_packs" table
ALTER TABLE "mf_packs" ENABLE ROW LEVEL SECURITY;
