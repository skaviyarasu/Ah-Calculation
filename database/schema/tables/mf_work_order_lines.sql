-- atlas:import mf_work_orders.sql
-- atlas:import sp_packs.sql

-- create "mf_work_order_lines" table
CREATE TABLE "mf_work_order_lines" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "work_order_id" uuid NOT NULL,
  "pack_model_id" uuid NOT NULL,
  "chemistry" text NOT NULL,
  "voltage_v" numeric(6,1) NOT NULL,
  "capacity_ah" numeric(7,1) NOT NULL,
  "quantity" integer NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "mf_work_order_lines_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "mf_work_orders" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mf_work_order_lines_pack_model_id_fkey" FOREIGN KEY ("pack_model_id") REFERENCES "sp_packs" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mf_work_order_lines_quantity_check" CHECK ((quantity >= 1) AND (quantity <= 500))
);
-- create index "mf_work_order_lines_work_order_id_idx" to table: "mf_work_order_lines"
CREATE INDEX "mf_work_order_lines_work_order_id_idx" ON "mf_work_order_lines" ("work_order_id");
-- set comment to table: "mf_work_order_lines"
COMMENT ON TABLE "mf_work_order_lines" IS 'Batteries of a work order: pack model from the pack list (chemistry, V, Ah copied) and quantity (KAN-231).';
-- enable row-level security for "mf_work_order_lines" table
ALTER TABLE "mf_work_order_lines" ENABLE ROW LEVEL SECURITY;
