-- create "sp_goal_plans" table
CREATE TABLE "sp_goal_plans" (
  "owner_id" uuid NOT NULL DEFAULT auth.uid(),
  "month" date NOT NULL,
  "status" text NOT NULL DEFAULT 'draft',
  "admin_comment" text NULL,
  "submitted_at" timestamptz NULL,
  "decided_by" uuid NULL,
  "decided_at" timestamptz NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("owner_id", "month"),
  CONSTRAINT "sp_goal_plans_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_goal_plans_decided_by_fkey" FOREIGN KEY ("decided_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_goal_plans_month_check" CHECK (month = (date_trunc('month'::text, (month)::timestamp without time zone))::date),
  CONSTRAINT "sp_goal_plans_status_check" CHECK (status = ANY (ARRAY['draft'::text, 'submitted'::text, 'approved'::text, 'sent_back'::text])),
  CONSTRAINT "sp_goal_plans_admin_comment_check" CHECK (((status <> 'sent_back'::text) OR ((admin_comment IS NOT NULL) AND (length(btrim(admin_comment)) >= 1))) AND ((admin_comment IS NULL) OR (length(admin_comment) <= 500)))
);
COMMENT ON TABLE "sp_goal_plans" IS 'A salesperson''s goal plan for a month: draft, submitted, approved or sent back (with the admin''s comment). Goals count only once approved (KAN-146).';
-- enable row-level security for "sp_goal_plans" table
ALTER TABLE "sp_goal_plans" ENABLE ROW LEVEL SECURITY;
