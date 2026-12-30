-- atlas:import mt_materials.sql
-- atlas:import mf_packs.sql

-- create "mt_stock_movements" table
CREATE TABLE "mt_stock_movements" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "material_id" uuid NOT NULL,
  "kind" text NOT NULL,
  "quantity" numeric(12,3) NOT NULL,
  "note" text NULL,
  "pack_id" uuid NULL,
  "created_by" uuid NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY ("id"),
  CONSTRAINT "mt_stock_movements_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "mt_materials" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mt_stock_movements_pack_id_fkey" FOREIGN KEY ("pack_id") REFERENCES "mf_packs" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mt_stock_movements_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "mt_stock_movements_kind_check" CHECK (kind = ANY (ARRAY['count'::text, 'received'::text, 'returned'::text, 'used'::text])),
  CONSTRAINT "mt_stock_movements_quantity_check" CHECK ((kind = 'count'::text) OR ((kind = 'used'::text) AND (quantity < (0)::numeric)) OR ((kind = ANY (ARRAY['received'::text, 'returned'::text])) AND (quantity > (0)::numeric))),
  CONSTRAINT "mt_stock_movements_note_check" CHECK (length(note) <= 500)
);
-- create index "mt_stock_movements_material_id_created_at_idx" to table: "mt_stock_movements"
CREATE INDEX "mt_stock_movements_material_id_created_at_idx" ON "mt_stock_movements" ("material_id", "created_at");
-- create index "mt_stock_movements_pack_id_idx" to table: "mt_stock_movements"
CREATE INDEX "mt_stock_movements_pack_id_idx" ON "mt_stock_movements" ("pack_id");
-- set comment to table: "mt_stock_movements"
COMMENT ON TABLE "mt_stock_movements" IS 'Canonical stock_movement for materials: every change of the stock; the stock on the shelf is their sum. count = difference to a count by hand, received, returned (reusable parts), used (assembly of a pack started). Never changed afterwards. Written only by the mt_ functions.';
-- enable row-level security for "mt_stock_movements" table
ALTER TABLE "mt_stock_movements" ENABLE ROW LEVEL SECURITY;
