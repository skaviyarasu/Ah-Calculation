-- atlas:import cell_grouping_rules.sql

-- create "cell_grouping_runs" table
CREATE TABLE "cell_grouping_runs" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "user_id" uuid NOT NULL DEFAULT auth.uid(),
  "user_email" text NULL,
  "chemistry" text NOT NULL,
  "rules_id" uuid NULL,
  "rules_file_name" text NULL,
  "input_kind" text NOT NULL,
  "input_file_name" text NOT NULL,
  "input_file_count" integer NOT NULL DEFAULT 1,
  "input_file_names" text[] NULL,
  "cells_read" integer NULL,
  "cells_removed" integer NOT NULL DEFAULT 0,
  "cells_not_converted" integer NOT NULL DEFAULT 0,
  "cells_grouped" integer NOT NULL,
  "group_counts" jsonb NOT NULL,
  "unassigned_count" integer NOT NULL DEFAULT 0,
  "rejected_count" integer NOT NULL DEFAULT 0,
  "input_path" text NULL,
  "report_path" text NULL,
  "raw_input_path" text NULL,
  "rerun_of" uuid NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "cell_grouping_runs_rerun_of_fkey" FOREIGN KEY ("rerun_of") REFERENCES "cell_grouping_runs" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "cell_grouping_runs_rules_id_fkey" FOREIGN KEY ("rules_id") REFERENCES "cell_grouping_rules" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "cell_grouping_runs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "cell_grouping_runs_input_kind_check" CHECK (input_kind = ANY (ARRAY['machine_export'::text, 'per_cell_reports'::text, 'csv'::text]))
);
-- create index "cell_grouping_runs_created_idx" to table: "cell_grouping_runs"
CREATE INDEX "cell_grouping_runs_created_idx" ON "cell_grouping_runs" ("created_at" DESC);
-- create index "cell_grouping_runs_rerun_of_idx" to table: "cell_grouping_runs"
CREATE UNIQUE INDEX "cell_grouping_runs_rerun_of_idx" ON "cell_grouping_runs" ("rerun_of") WHERE (rerun_of IS NOT NULL);
-- set comment to table: "cell_grouping_runs"
COMMENT ON TABLE "cell_grouping_runs" IS 'Grading history: one row per successful Assign groups. Insert by processors, read by admins, never updated.';
-- enable row-level security for "cell_grouping_runs" table
ALTER TABLE "cell_grouping_runs" ENABLE ROW LEVEL SECURITY;
