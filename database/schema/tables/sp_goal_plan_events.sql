-- atlas:import sp_goal_plans.sql

-- create "sp_goal_plan_events" table
CREATE TABLE "sp_goal_plan_events" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "owner_id" uuid NOT NULL,
  "month" date NOT NULL,
  "from_status" text NULL,
  "to_status" text NOT NULL,
  "comment" text NULL,
  "goals" integer NOT NULL DEFAULT 0,
  "goal_kwh" numeric(14,3) NOT NULL DEFAULT 0,
  "changed_by" uuid NULL,
  "changed_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_goal_plan_events_plan_fkey" FOREIGN KEY ("owner_id", "month") REFERENCES "sp_goal_plans" ("owner_id", "month") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "sp_goal_plan_events_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL
);
CREATE INDEX "sp_goal_plan_events_owner_id_month_idx" ON "sp_goal_plan_events" ("owner_id", "month");
COMMENT ON TABLE "sp_goal_plan_events" IS 'Every status change of a goal plan with the goals and kWh at that moment, written by a trigger, add-only (KAN-146).';
-- enable row-level security for "sp_goal_plan_events" table
ALTER TABLE "sp_goal_plan_events" ENABLE ROW LEVEL SECURITY;
