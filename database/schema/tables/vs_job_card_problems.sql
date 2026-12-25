-- atlas:import vs_job_card_quotations.sql
-- atlas:import vs_job_cards.sql
-- atlas:import vs_problem_types.sql
-- atlas:import vs_technicians.sql
-- atlas:import vs_vendors.sql

-- create "vs_job_card_problems" table
CREATE TABLE "vs_job_card_problems" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "description" text NOT NULL,
  "diagnosis" text NULL,
  "technician_id" uuid NULL,
  "status" text NOT NULL DEFAULT 'open',
  "sort_order" integer NOT NULL DEFAULT 0,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "problem_type_id" uuid NULL,
  "source" text NOT NULL DEFAULT 'customer',
  "estimated_hours" numeric NULL,
  "approval" text NOT NULL DEFAULT 'pending',
  "approval_via" text NULL,
  "approval_note" text NULL,
  "approval_at" timestamptz NULL,
  "approval_by" uuid NULL,
  "approval_quotation_id" uuid NULL,
  "needs_analysis" boolean NOT NULL DEFAULT false,
  "analysis_hours" numeric(6,2) NULL,
  "analysis_technician_id" uuid NULL,
  "analysis_started_at" timestamptz NULL,
  "analysis_done_at" timestamptz NULL,
  "findings" text NULL,
  "spares_state" text NOT NULL DEFAULT 'not_checked',
  "spares_eta" timestamptz NULL,
  "spares_note" text NULL,
  "outsourced" boolean NOT NULL DEFAULT false,
  "outsource_vendor_id" uuid NULL,
  "outsource_sent_at" timestamptz NULL,
  "outsource_due_at" timestamptz NULL,
  "outsource_returned_at" timestamptz NULL,
  "comeback_of_problem_id" uuid NULL,
  "comeback_state" text NULL,
  "comeback_note" text NULL,
  "comeback_decided_at" timestamptz NULL,
  "comeback_decided_by" uuid NULL,
  "planned_start_at" timestamptz NULL,
  "planned_end_at" timestamptz NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_problems_analysis_technician_id_fkey" FOREIGN KEY ("analysis_technician_id") REFERENCES "vs_technicians" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_problems_approval_by_fkey" FOREIGN KEY ("approval_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_card_problems_approval_quotation_id_fkey" FOREIGN KEY ("approval_quotation_id") REFERENCES "vs_job_card_quotations" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_problems_comeback_decided_by_fkey" FOREIGN KEY ("comeback_decided_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_problems_comeback_of_problem_id_fkey" FOREIGN KEY ("comeback_of_problem_id") REFERENCES "vs_job_card_problems" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_problems_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_problems_outsource_vendor_id_fkey" FOREIGN KEY ("outsource_vendor_id") REFERENCES "vs_vendors" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_job_card_problems_problem_type_id_fkey" FOREIGN KEY ("problem_type_id") REFERENCES "vs_problem_types" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_problems_technician_id_fkey" FOREIGN KEY ("technician_id") REFERENCES "vs_technicians" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_problems_analysis_check" CHECK (((analysis_started_at IS NULL) AND (analysis_done_at IS NULL) AND (findings IS NULL)) OR ((analysis_started_at IS NOT NULL) AND needs_analysis AND ((analysis_done_at IS NULL) OR ((analysis_done_at >= analysis_started_at) AND (findings IS NOT NULL) AND (btrim(findings) <> ''::text))))),
  CONSTRAINT "vs_job_card_problems_analysis_hours_check" CHECK ((analysis_hours IS NULL) OR (analysis_hours > (0)::numeric)),
  CONSTRAINT "vs_job_card_problems_approval_check" CHECK (approval = ANY (ARRAY['pending'::text, 'approved'::text, 'declined'::text])),
  CONSTRAINT "vs_job_card_problems_approval_via_check" CHECK ((approval_via IS NULL) OR (approval_via = ANY (ARRAY['phone'::text, 'whatsapp'::text, 'sms'::text, 'email'::text, 'in_person'::text]))),
  CONSTRAINT "vs_job_card_problems_comeback_check" CHECK ((((comeback_state IS NULL) = (comeback_of_problem_id IS NULL)) OR (comeback_state = ANY (ARRAY['confirmed'::text, 'dismissed'::text]))) AND (((comeback_state = 'dismissed'::text) IS NOT TRUE) OR ((comeback_note IS NOT NULL) AND (btrim(comeback_note) <> ''::text)))),
  CONSTRAINT "vs_job_card_problems_comeback_state_check" CHECK ((comeback_state IS NULL) OR (comeback_state = ANY (ARRAY['suggested'::text, 'confirmed'::text, 'dismissed'::text]))),
  CONSTRAINT "vs_job_card_problems_estimated_hours_check" CHECK ((estimated_hours IS NULL) OR (estimated_hours > (0)::numeric)),
  CONSTRAINT "vs_job_card_problems_outsource_check" CHECK ((outsourced OR ((outsource_sent_at IS NULL) AND (outsource_returned_at IS NULL))) AND ((outsource_sent_at IS NULL) OR ((outsource_vendor_id IS NOT NULL) AND (outsource_due_at IS NOT NULL) AND (outsource_due_at >= outsource_sent_at))) AND ((outsource_returned_at IS NULL) OR ((outsource_sent_at IS NOT NULL) AND (outsource_returned_at >= outsource_sent_at)))),
  CONSTRAINT "vs_job_card_problems_planned_check" CHECK (((planned_start_at IS NULL) = (planned_end_at IS NULL)) AND ((planned_end_at IS NULL) OR (planned_end_at >= planned_start_at))),
  CONSTRAINT "vs_job_card_problems_source_check" CHECK (source = ANY (ARRAY['customer'::text, 'inspection'::text])),
  CONSTRAINT "vs_job_card_problems_spares_eta_check" CHECK ((spares_state <> 'ordered'::text) OR (spares_eta IS NOT NULL)),
  CONSTRAINT "vs_job_card_problems_spares_state_check" CHECK (spares_state = ANY (ARRAY['not_checked'::text, 'in_hand'::text, 'to_order'::text, 'ordered'::text, 'not_available'::text])),
  CONSTRAINT "vs_job_card_problems_status_check" CHECK (status = ANY (ARRAY['open'::text, 'fixed'::text, 'not_fixed'::text]))
);
-- create index "vs_job_card_problems_analysis_technician_idx" to table: "vs_job_card_problems"
CREATE INDEX "vs_job_card_problems_analysis_technician_idx" ON "vs_job_card_problems" ("analysis_technician_id");
-- create index "vs_job_card_problems_card_idx" to table: "vs_job_card_problems"
CREATE INDEX "vs_job_card_problems_card_idx" ON "vs_job_card_problems" ("job_card_id");
-- create index "vs_job_card_problems_comeback_decided_by_idx" to table: "vs_job_card_problems"
CREATE INDEX "vs_job_card_problems_comeback_decided_by_idx" ON "vs_job_card_problems" ("comeback_decided_by");
-- create index "vs_job_card_problems_comeback_of_idx" to table: "vs_job_card_problems"
CREATE INDEX "vs_job_card_problems_comeback_of_idx" ON "vs_job_card_problems" ("comeback_of_problem_id");
-- create index "vs_job_card_problems_outsource_vendor_idx" to table: "vs_job_card_problems"
CREATE INDEX "vs_job_card_problems_outsource_vendor_idx" ON "vs_job_card_problems" ("outsource_vendor_id");
-- create index "vs_job_card_problems_schedule_idx" to table: "vs_job_card_problems"
CREATE INDEX "vs_job_card_problems_schedule_idx" ON "vs_job_card_problems" ("technician_id", "planned_start_at") WHERE (planned_start_at IS NOT NULL);
-- set comment to column: "approval" on table: "vs_job_card_problems"
COMMENT ON COLUMN "vs_job_card_problems"."approval" IS 'Customer decision: pending / approved / declined (declined = advised work, kept on the card).';
-- set comment to column: "needs_analysis" on table: "vs_job_card_problems"
COMMENT ON COLUMN "vs_job_card_problems"."needs_analysis" IS 'Needs an analysis before it can be quoted or approved (KAN-103); defaults from the problem type.';
-- set comment to column: "analysis_started_at" on table: "vs_job_card_problems"
COMMENT ON COLUMN "vs_job_card_problems"."analysis_started_at" IS 'Set only through vs_start_problem_analysis.';
-- set comment to column: "analysis_done_at" on table: "vs_job_card_problems"
COMMENT ON COLUMN "vs_job_card_problems"."analysis_done_at" IS 'Set only through vs_finish_problem_analysis, with the findings.';
-- set comment to column: "spares_state" on table: "vs_job_card_problems"
COMMENT ON COLUMN "vs_job_card_problems"."spares_state" IS 'Readiness of spares, by hand (KAN-92): not_checked, in_hand (or none needed), to_order (spares_eta = expected date, optional), ordered (with spares_eta), not_available (KAN-241: told to the customer in the quotation; the problem is not planned or started).';
-- set comment to column: "outsourced" on table: "vs_job_card_problems"
COMMENT ON COLUMN "vs_job_card_problems"."outsourced" IS 'Done by an outside vendor; ready when outsource_returned_at is set. Defaults from the problem type.';
-- set comment to column: "comeback_state" on table: "vs_job_card_problems"
COMMENT ON COLUMN "vs_job_card_problems"."comeback_state" IS 'KAN-102: suggested (matched, awaiting the advisor), confirmed (a comeback; counts against the earlier problem), dismissed (with a reason).';
-- set comment to column: "planned_start_at" on table: "vs_job_card_problems"
COMMENT ON COLUMN "vs_job_card_problems"."planned_start_at" IS 'KAN-93: scheduled start for technician_id; set only through vs_schedule_problem.';
-- enable row-level security for "vs_job_card_problems" table
ALTER TABLE "vs_job_card_problems" ENABLE ROW LEVEL SECURITY;
