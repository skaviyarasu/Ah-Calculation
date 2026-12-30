-- atlas:import mt_materials.sql
-- atlas:import mf_packs.sql

-- create "mt_pack_materials" table
CREATE TABLE "mt_pack_materials" (
  "pack_id" uuid NOT NULL,
  "material_id" uuid NOT NULL,
  "quantity" numeric(12,3) NOT NULL,
  "used_at" timestamptz NULL,
  PRIMARY KEY ("pack_id", "material_id"),
  CONSTRAINT "mt_pack_materials_pack_id_fkey" FOREIGN KEY ("pack_id") REFERENCES "mf_packs" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "mt_pack_materials_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "mt_materials" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mt_pack_materials_quantity_check" CHECK (quantity > (0)::numeric)
);
-- create index "mt_pack_materials_reserved_idx" to table: "mt_pack_materials"
CREATE INDEX "mt_pack_materials_reserved_idx" ON "mt_pack_materials" ("material_id") WHERE (used_at IS NULL);
-- set comment to table: "mt_pack_materials"
COMMENT ON TABLE "mt_pack_materials" IS 'Materials of one pack, copied from the recipe when the pack is released (a later recipe change does not touch it). Reserved until assembly starts (used_at). Packs released before there was a recipe have none.';
-- enable row-level security for "mt_pack_materials" table
ALTER TABLE "mt_pack_materials" ENABLE ROW LEVEL SECURITY;
