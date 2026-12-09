-- create "cell_grouping_rules" table
CREATE TABLE "cell_grouping_rules" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "chemistry" text NOT NULL,
  "file_name" text NOT NULL,
  "yaml_text" text NOT NULL,
  "uploaded_by" uuid NULL DEFAULT auth.uid(),
  "uploaded_by_email" text NULL,
  "uploaded_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "cell_grouping_rules_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "cell_grouping_rules_chemistry_check" CHECK (length(TRIM(BOTH FROM chemistry)) > 0),
  CONSTRAINT "cell_grouping_rules_yaml_text_check" CHECK (length(yaml_text) > 0)
);
-- create index "cell_grouping_rules_chemistry_idx" to table: "cell_grouping_rules"
CREATE INDEX "cell_grouping_rules_chemistry_idx" ON "cell_grouping_rules" ("chemistry", "uploaded_at" DESC);
-- set comment to table: "cell_grouping_rules"
COMMENT ON TABLE "cell_grouping_rules" IS 'Published cell-grouping YAML rules, one row per version; newest per chemistry is active.';
-- enable row-level security for "cell_grouping_rules" table
ALTER TABLE "cell_grouping_rules" ENABLE ROW LEVEL SECURITY;
