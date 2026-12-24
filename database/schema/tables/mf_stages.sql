-- create "mf_stages" table
CREATE TABLE "mf_stages" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "code" text NOT NULL,
  "name" text NOT NULL,
  "seq" integer NOT NULL,
  "on_line" boolean NOT NULL DEFAULT true,
  "budget_minutes" integer NULL,
  "parallel" integer NOT NULL DEFAULT 1,
  PRIMARY KEY ("id"),
  CONSTRAINT "mf_stages_code_key" UNIQUE ("code"),
  CONSTRAINT "mf_stages_code_check" CHECK (code = ANY (ARRAY['assembly'::text, 'welding'::text, 'bms'::text, 'ageing'::text, 'packing'::text, 'dismantling'::text])),
  CONSTRAINT "mf_stages_name_check" CHECK ((length(btrim(name)) >= 1) AND (length(name) <= 60)),
  CONSTRAINT "mf_stages_budget_minutes_check" CHECK ((budget_minutes > 0) AND (budget_minutes <= 10080)),
  CONSTRAINT "mf_stages_parallel_check" CHECK ((parallel >= 1) AND (parallel <= 50))
);
-- set comment to table: "mf_stages"
COMMENT ON TABLE "mf_stages" IS 'Pack line stages of PR-MFG-01 in order (seq): assembly and balancing, spot welding, BMS installation, ageing test, packing and stickering; dismantling is off the line (failed packs). Stage time budget in working minutes and people or machines working in parallel, set by the production admin (KAN-231).';
-- enable row-level security for "mf_stages" table
ALTER TABLE "mf_stages" ENABLE ROW LEVEL SECURITY;
