-- atlas:import vs_problem_types.sql

-- create "vs_problem_type_spares" table
CREATE TABLE "vs_problem_type_spares" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "problem_type_id" uuid NOT NULL,
  "description" text NOT NULL,
  "part_no" text NULL,
  "quantity" numeric(10,2) NOT NULL DEFAULT 1,
  "unit_price" numeric(14,2) NOT NULL DEFAULT 0,
  "gst_pct" numeric(5,2) NOT NULL DEFAULT 18,
  "sort_order" integer NOT NULL DEFAULT 0,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_problem_type_spares_problem_type_id_fkey" FOREIGN KEY ("problem_type_id") REFERENCES "vs_problem_types" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_problem_type_spares_description_check" CHECK (btrim(description) <> ''::text),
  CONSTRAINT "vs_problem_type_spares_gst_pct_check" CHECK ((gst_pct >= (0)::numeric) AND (gst_pct <= (100)::numeric)),
  CONSTRAINT "vs_problem_type_spares_quantity_check" CHECK (quantity > (0)::numeric),
  CONSTRAINT "vs_problem_type_spares_unit_price_check" CHECK (unit_price >= (0)::numeric)
);
-- create index "vs_problem_type_spares_type_idx" to table: "vs_problem_type_spares"
CREATE INDEX "vs_problem_type_spares_type_idx" ON "vs_problem_type_spares" ("problem_type_id");
-- set comment to table: "vs_problem_type_spares"
COMMENT ON TABLE "vs_problem_type_spares" IS 'Standard spares of a problem type, copied into a quotation as a starting point.';
-- enable row-level security for "vs_problem_type_spares" table
ALTER TABLE "vs_problem_type_spares" ENABLE ROW LEVEL SECURITY;
