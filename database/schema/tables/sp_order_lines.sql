-- atlas:import sp_orders.sql
-- atlas:import sp_packs.sql

-- create "sp_order_lines" table
CREATE TABLE "sp_order_lines" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "order_id" uuid NOT NULL,
  "pack_id" uuid NOT NULL,
  "chemistry" text NOT NULL,
  "voltage_v" numeric(6,1) NOT NULL,
  "capacity_ah" numeric(7,1) NOT NULL,
  "quantity" integer NOT NULL,
  "list_unit_price" numeric(14,2) NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_order_lines_order_id_pack_id_key" UNIQUE ("order_id", "pack_id"),
  CONSTRAINT "sp_order_lines_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "sp_orders" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "sp_order_lines_pack_id_fkey" FOREIGN KEY ("pack_id") REFERENCES "sp_packs" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_order_lines_chemistry_check" CHECK (chemistry = ANY (ARRAY['LFP'::text, 'NMC'::text])),
  CONSTRAINT "sp_order_lines_quantity_check" CHECK ((quantity >= 1) AND (quantity <= 1000000))
);
CREATE INDEX "sp_order_lines_pack_id_idx" ON "sp_order_lines" ("pack_id");
COMMENT ON TABLE "sp_order_lines" IS 'Packs on an order with their chemistry, V and Ah as they were and the price-list price of one pack before GST when placed (null = no price per Wh then). Written only by sp_place_order (KAN-145).';
-- enable row-level security for "sp_order_lines" table
ALTER TABLE "sp_order_lines" ENABLE ROW LEVEL SECURITY;
