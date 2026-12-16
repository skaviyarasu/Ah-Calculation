-- atlas:import sp_goal_plans.sql
-- atlas:import sp_leads.sql

-- create "sp_goals" table
CREATE TABLE "sp_goals" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "owner_id" uuid NOT NULL DEFAULT auth.uid(),
  "month" date NOT NULL,
  "lead_id" uuid NOT NULL,
  "goal_kwh" numeric(12,3) NOT NULL,
  "goal_revenue" numeric(14,2) NOT NULL,
  "close_by" date NOT NULL,
  "note" text NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_goals_owner_id_month_lead_id_key" UNIQUE ("owner_id", "month", "lead_id"),
  CONSTRAINT "sp_goals_plan_fkey" FOREIGN KEY ("owner_id", "month") REFERENCES "sp_goal_plans" ("owner_id", "month") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "sp_goals_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "sp_leads" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_goals_goal_kwh_check" CHECK (goal_kwh > (0)::numeric),
  CONSTRAINT "sp_goals_goal_revenue_check" CHECK (goal_revenue >= (0)::numeric),
  CONSTRAINT "sp_goals_close_by_check" CHECK ((close_by >= month) AND (close_by < (month + '1 mon'::interval))),
  CONSTRAINT "sp_goals_note_check" CHECK (length(note) <= 300)
);
CREATE INDEX "sp_goals_lead_id_idx" ON "sp_goals" ("lead_id");
COMMENT ON TABLE "sp_goals" IS 'A goal on one of the salesperson''s leads for a month: kWh, revenue before GST, close-by date in the month (KAN-146). Changes only while the month''s plan is a draft or sent back.';
-- enable row-level security for "sp_goals" table
ALTER TABLE "sp_goals" ENABLE ROW LEVEL SECURITY;
