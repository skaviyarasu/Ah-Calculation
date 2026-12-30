-- create "mt_materials" table
CREATE TABLE "mt_materials" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "kind" text NOT NULL,
  "unit" text NOT NULL,
  "low_level" numeric(12,3) NULL,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_by" uuid NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_by" uuid NULL DEFAULT auth.uid(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "mt_materials_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "mt_materials_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "mt_materials_name_check" CHECK ((length(btrim(name)) >= 1) AND (length(name) <= 120)),
  CONSTRAINT "mt_materials_kind_check" CHECK (kind = ANY (ARRAY['cell'::text, 'bms'::text, 'strip'::text, 'case'::text, 'wire'::text, 'connector'::text, 'other'::text])),
  CONSTRAINT "mt_materials_unit_check" CHECK (unit = ANY (ARRAY['pcs'::text, 'm'::text, 'kg'::text, 'g'::text, 'litre'::text, 'roll'::text, 'sheet'::text])),
  CONSTRAINT "mt_materials_low_level_check" CHECK (low_level >= (0)::numeric)
);
-- create index "mt_materials_name_key" to table: "mt_materials"
CREATE UNIQUE INDEX "mt_materials_name_key" ON "mt_materials" ((lower(regexp_replace(name, '\s+'::text, ''::text, 'g'::text))));
-- set comment to table: "mt_materials"
COMMENT ON TABLE "mt_materials" IS 'Raw materials and components for production (no canonical entity yet; canonical product is only what is sold): the predefined list people pick from. The same name cannot be there twice, whatever the capitals and spaces. low_level = warn below this free quantity. Written only by mt_save_material.';
-- enable row-level security for "mt_materials" table
ALTER TABLE "mt_materials" ENABLE ROW LEVEL SECURITY;
