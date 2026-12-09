-- create "vs_unit_tag_counter" table
CREATE TABLE "vs_unit_tag_counter" (
  "id" boolean NOT NULL DEFAULT true,
  "last_no" integer NOT NULL DEFAULT 0,
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_unit_tag_counter_one_row" CHECK (id)
);
-- set comment to table: "vs_unit_tag_counter"
COMMENT ON TABLE "vs_unit_tag_counter" IS 'Last app-generated unit tag number (U-000001); written only by vs_units_before_write (no policies).';
-- enable row-level security for "vs_unit_tag_counter" table
ALTER TABLE "vs_unit_tag_counter" ENABLE ROW LEVEL SECURITY;
