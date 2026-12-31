-- atlas:import mt_materials.sql
-- atlas:import sp_packs.sql

-- create "mt_bill_of_material_lines" table
CREATE TABLE "mt_bill_of_material_lines" (
  "pack_model_id" uuid NOT NULL,
  "material_id" uuid NOT NULL,
  "quantity" numeric(12,3) NOT NULL,
  PRIMARY KEY ("pack_model_id", "material_id"),
  CONSTRAINT "mt_bill_of_material_lines_pack_model_id_fkey" FOREIGN KEY ("pack_model_id") REFERENCES "sp_packs" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "mt_bill_of_material_lines_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "mt_materials" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mt_bill_of_material_lines_quantity_check" CHECK (quantity > (0)::numeric)
);
-- create index "mt_bill_of_material_lines_material_id_idx" to table: "mt_bill_of_material_lines"
CREATE INDEX "mt_bill_of_material_lines_material_id_idx" ON "mt_bill_of_material_lines" ("material_id");
-- set comment to table: "mt_bill_of_material_lines"
COMMENT ON TABLE "mt_bill_of_material_lines" IS 'Battery recipe, canonical bill_of_material_line: how much of each material goes into one battery of a pack model. Written only by mt_save_recipe.';
-- enable row-level security for "mt_bill_of_material_lines" table
ALTER TABLE "mt_bill_of_material_lines" ENABLE ROW LEVEL SECURITY;
