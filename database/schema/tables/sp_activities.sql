-- atlas:import sp_leads.sql
-- atlas:import sp_goals.sql

-- create "sp_activities" table
CREATE TABLE "sp_activities" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "owner_id" uuid NOT NULL DEFAULT auth.uid(),
  "lead_id" uuid NOT NULL,
  "goal_id" uuid NULL,
  "kind" text NOT NULL,
  "title" text NULL,
  "due_on" date NOT NULL,
  "status" text NOT NULL DEFAULT 'planned',
  "outcome" text NULL,
  "closed_at" timestamptz NULL,
  "reschedules" integer NOT NULL DEFAULT 0,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "sent_by" uuid NULL,
  "comment" text NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_activities_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_activities_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "sp_leads" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "sp_activities_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "sp_goals" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_activities_sent_by_fkey" FOREIGN KEY ("sent_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_activities_kind_check" CHECK (kind = ANY (ARRAY['call'::text, 'visit'::text, 'demo'::text, 'price_list'::text, 'follow_up'::text, 'negotiation'::text, 'order'::text, 'admin_comment'::text])),
  CONSTRAINT "sp_activities_comment_check" CHECK (((kind = 'admin_comment'::text) AND (sent_by IS NOT NULL) AND (comment IS NOT NULL) AND (length(btrim(comment)) >= 1) AND (length(comment) <= 500)) OR ((kind <> 'admin_comment'::text) AND (sent_by IS NULL) AND (comment IS NULL))),
  CONSTRAINT "sp_activities_status_check" CHECK (status = ANY (ARRAY['planned'::text, 'done'::text, 'cancelled'::text])),
  CONSTRAINT "sp_activities_title_check" CHECK (length(title) <= 120),
  CONSTRAINT "sp_activities_outcome_check" CHECK (((status = 'planned'::text) AND (outcome IS NULL) AND (closed_at IS NULL)) OR ((status <> 'planned'::text) AND (outcome IS NOT NULL) AND (length(btrim(outcome)) >= 1) AND (length(outcome) <= 300) AND (closed_at IS NOT NULL)))
);
CREATE INDEX "sp_activities_owner_id_status_due_on_idx" ON "sp_activities" ("owner_id", "status", "due_on");
CREATE INDEX "sp_activities_lead_id_idx" ON "sp_activities" ("lead_id");
CREATE INDEX "sp_activities_goal_id_idx" ON "sp_activities" ("goal_id");
-- create index "sp_activities_sent_by_idx" to table: "sp_activities"
CREATE INDEX "sp_activities_sent_by_idx" ON "sp_activities" ("sent_by");
COMMENT ON TABLE "sp_activities" IS 'A sales activity on a lead, optionally toward that month''s goal: planned, done with an outcome, or cancelled with a reason; the due date moves only with a reason (KAN-147). An admin''s comment on the lead (kind admin_comment, sent_by, comment) is due the day it is sent and closes only with the salesperson''s reply (KAN-262).';
-- enable row-level security for "sp_activities" table
ALTER TABLE "sp_activities" ENABLE ROW LEVEL SECURITY;
