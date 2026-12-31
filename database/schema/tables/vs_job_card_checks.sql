-- atlas:import vs_checklist_items.sql
-- atlas:import vs_job_card_problems.sql
-- atlas:import vs_job_cards.sql
-- atlas:import vs_technicians.sql

-- create "vs_job_card_checks" table
CREATE TABLE "vs_job_card_checks" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "problem_id" uuid NULL,
  "checklist_item_id" uuid NULL,
  "label" text NOT NULL,
  "sort_order" integer NOT NULL DEFAULT 0,
  "result" text NULL,
  "notes" text NULL,
  "raised_problem_id" uuid NULL,
  "checked_by" uuid NULL,
  "checked_at" timestamptz NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "technician_id" uuid NULL,
  "action_label" text NULL,
  "answer_format" text NOT NULL DEFAULT 'ok',
  "problem_answer" text NULL,
  "photo_when_not_ok" boolean NOT NULL DEFAULT false,
  "photo_path" text NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_checks_checked_by_fkey" FOREIGN KEY ("checked_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_card_checks_checklist_item_id_fkey" FOREIGN KEY ("checklist_item_id") REFERENCES "vs_checklist_items" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_checks_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_checks_problem_id_fkey" FOREIGN KEY ("problem_id") REFERENCES "vs_job_card_problems" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_checks_raised_problem_id_fkey" FOREIGN KEY ("raised_problem_id") REFERENCES "vs_job_card_problems" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_checks_technician_id_fkey" FOREIGN KEY ("technician_id") REFERENCES "vs_technicians" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_job_card_checks_action_result_check" CHECK ((result IS NULL) OR (result <> ALL (ARRAY['action_pending'::text, 'action_done'::text])) OR (action_label IS NOT NULL)),
  CONSTRAINT "vs_job_card_checks_result_check" CHECK (result = ANY (ARRAY['ok'::text, 'not_ok'::text, 'na'::text, 'action_pending'::text, 'action_done'::text])),
  CONSTRAINT "vs_job_card_checks_answer_format_check" CHECK (((answer_format = 'ok'::text) AND (problem_answer IS NULL)) OR ((answer_format = 'yes_no'::text) AND (problem_answer IS NOT NULL) AND (problem_answer = ANY (ARRAY['yes'::text, 'no'::text])))),
  CONSTRAINT "vs_job_card_checks_action_format_check" CHECK ((action_label IS NULL) OR ((answer_format = 'ok'::text) AND (NOT photo_when_not_ok)))
);
-- create index "vs_job_card_checks_card_idx" to table: "vs_job_card_checks"
CREATE INDEX "vs_job_card_checks_card_idx" ON "vs_job_card_checks" ("job_card_id");
-- set comment to table: "vs_job_card_checks"
COMMENT ON TABLE "vs_job_card_checks" IS 'Inspection checks of a job card: per problem (problem_id) or general (NULL). A Not OK general check can raise a new problem.';
-- set comment to column: "action_label" on table: "vs_job_card_checks"
COMMENT ON COLUMN "vs_job_card_checks"."action_label" IS 'Copied from the checklist item: what to do when the check is not right; allows the results action_pending and action_done (KAN-125).';
-- set comment to column: "answer_format" on table: "vs_job_card_checks"
COMMENT ON COLUMN "vs_job_card_checks"."answer_format" IS 'Copied from the checklist item. How the check is answered: ok = OK / Not OK / N/A; yes_no = a question answered Yes / No / N/A.';
-- set comment to column: "problem_answer" on table: "vs_job_card_checks"
COMMENT ON COLUMN "vs_job_card_checks"."problem_answer" IS 'Copied from the checklist item. Question (yes_no) only: the answer that means a problem (yes or no); it is stored as result not_ok.';
-- set comment to column: "photo_when_not_ok" on table: "vs_job_card_checks"
COMMENT ON COLUMN "vs_job_card_checks"."photo_when_not_ok" IS 'Copied from the checklist item. The technician must add a photo when the check is a problem.';
-- set comment to column: "photo_path" on table: "vs_job_card_checks"
COMMENT ON COLUMN "vs_job_card_checks"."photo_path" IS 'Photo of the problem in the storage bucket service-check-photos: job card id / check id / file; only with result not_ok.';
-- enable row-level security for "vs_job_card_checks" table
ALTER TABLE "vs_job_card_checks" ENABLE ROW LEVEL SECURITY;
