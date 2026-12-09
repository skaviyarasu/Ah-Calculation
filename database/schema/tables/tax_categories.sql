-- atlas:import tax_rates.sql

-- create "tax_categories" table
CREATE TABLE "tax_categories" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "category_name" text NOT NULL,
  "description" text NULL,
  "default_tax_rate_id" uuid NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "tax_categories_category_name_key" UNIQUE ("category_name"),
  CONSTRAINT "tax_categories_default_tax_rate_id_fkey" FOREIGN KEY ("default_tax_rate_id") REFERENCES "tax_rates" ("id") ON UPDATE NO ACTION ON DELETE SET NULL
);
-- enable row-level security for "tax_categories" table
ALTER TABLE "tax_categories" ENABLE ROW LEVEL SECURITY;
