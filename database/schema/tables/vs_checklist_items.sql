-- atlas:import vs_problem_types.sql
-- atlas:import vs_service_types.sql

-- create "vs_checklist_items" table
CREATE TABLE "vs_checklist_items" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "problem_type_id" uuid NULL,
  "label" text NOT NULL,
  "sort_order" integer NOT NULL DEFAULT 0,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "service_type_id" uuid NULL,
  "unit_kind" text NULL,
  "action_label" text NULL,
  "visit_kinds" text[] NULL,
  "answer_format" text NOT NULL DEFAULT 'ok',
  "problem_answer" text NULL,
  "photo_when_not_ok" boolean NOT NULL DEFAULT false,
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_checklist_items_problem_type_id_fkey" FOREIGN KEY ("problem_type_id") REFERENCES "vs_problem_types" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_checklist_items_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "vs_service_types" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_checklist_items_action_label_check" CHECK ((action_label IS NULL) OR ((problem_type_id IS NULL) AND (btrim(action_label) <> ''::text))),
  CONSTRAINT "vs_checklist_items_owner_check" CHECK ((problem_type_id IS NULL) = (service_type_id IS NOT NULL)),
  CONSTRAINT "vs_checklist_items_unit_kind_check" CHECK (((unit_kind IS NULL) OR (unit_kind = ANY (ARRAY['battery_pack'::text, 'controller'::text, 'charger'::text, 'motor'::text, 'other'::text]))) AND ((unit_kind IS NULL) OR (problem_type_id IS NULL))),
  CONSTRAINT "vs_checklist_items_visit_kinds_check" CHECK ((visit_kinds IS NULL) OR ((problem_type_id IS NULL) AND (cardinality(visit_kinds) > 0) AND (visit_kinds <@ ARRAY['general'::text, 'problem'::text, 'field'::text]))),
  CONSTRAINT "vs_checklist_items_answer_format_check" CHECK (((answer_format = 'ok'::text) AND (problem_answer IS NULL)) OR ((answer_format = 'yes_no'::text) AND (problem_answer IS NOT NULL) AND (problem_answer = ANY (ARRAY['yes'::text, 'no'::text])))),
  CONSTRAINT "vs_checklist_items_action_format_check" CHECK ((action_label IS NULL) OR ((answer_format = 'ok'::text) AND (NOT photo_when_not_ok)))
);
-- create index "vs_checklist_items_general_idx" to table: "vs_checklist_items"
CREATE INDEX "vs_checklist_items_general_idx" ON "vs_checklist_items" ("service_type_id", "sort_order");
-- create index "vs_checklist_items_type_idx" to table: "vs_checklist_items"
CREATE INDEX "vs_checklist_items_type_idx" ON "vs_checklist_items" ("problem_type_id", "sort_order");
-- set comment to table: "vs_checklist_items"
COMMENT ON TABLE "vs_checklist_items" IS 'Checklist items of a problem type, or (problem_type_id NULL, service_type_id set) the general checklist of a service type.';
-- set comment to column: "unit_kind" on table: "vs_checklist_items"
COMMENT ON COLUMN "vs_checklist_items"."unit_kind" IS 'General checklist only: the kind of unit the check is for; null = every kind (KAN-122).';
-- set comment to column: "action_label" on table: "vs_checklist_items"
COMMENT ON COLUMN "vs_checklist_items"."action_label" IS 'General checklist only: what to do when the check is not right (e.g. Charge the battery); null = a plain check (KAN-125).';
-- set comment to column: "visit_kinds" on table: "vs_checklist_items"
COMMENT ON COLUMN "vs_checklist_items"."visit_kinds" IS 'General checklist only: the visit kinds the check is for (general, problem, field); null = every visit (KAN-126).';
-- set comment to column: "answer_format" on table: "vs_checklist_items"
COMMENT ON COLUMN "vs_checklist_items"."answer_format" IS 'How the check is answered: ok = OK / Not OK / N/A; yes_no = a question answered Yes / No / N/A.';
-- set comment to column: "problem_answer" on table: "vs_checklist_items"
COMMENT ON COLUMN "vs_checklist_items"."problem_answer" IS 'Question (yes_no) only: the answer that means a problem (yes or no); it is stored as result not_ok.';
-- set comment to column: "photo_when_not_ok" on table: "vs_checklist_items"
COMMENT ON COLUMN "vs_checklist_items"."photo_when_not_ok" IS 'The technician must add a photo when the check is a problem.';
-- enable row-level security for "vs_checklist_items" table
ALTER TABLE "vs_checklist_items" ENABLE ROW LEVEL SECURITY;
