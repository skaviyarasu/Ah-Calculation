-- atlas:import sp_warranties.sql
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
  "lines" jsonb NULL,
  "warranty_id" uuid NULL,
  "warranty_name" text NULL,
  "added_status" text NULL,
  "added_comment" text NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_goals_owner_id_month_lead_id_key" UNIQUE ("owner_id", "month", "lead_id"),
  CONSTRAINT "sp_goals_plan_fkey" FOREIGN KEY ("owner_id", "month") REFERENCES "sp_goal_plans" ("owner_id", "month") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "sp_goals_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "sp_leads" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_goals_warranty_id_fkey" FOREIGN KEY ("warranty_id") REFERENCES "sp_warranties" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_goals_lines_check" CHECK ((lines IS NULL) OR ((jsonb_typeof(lines) = 'array'::text) AND (jsonb_array_length(lines) >= 1) AND (jsonb_array_length(lines) <= 50))),
  CONSTRAINT "sp_goals_warranty_name_check" CHECK (length(warranty_name) <= 60),
  CONSTRAINT "sp_goals_added_status_check" CHECK (added_status = ANY (ARRAY['waiting'::text, 'approved'::text, 'declined'::text])),
  CONSTRAINT "sp_goals_added_comment_check" CHECK (((added_comment IS NULL) OR (length(added_comment) <= 300)) AND ((added_status IS DISTINCT FROM 'declined'::text) OR ((added_comment IS NOT NULL) AND (length(btrim(added_comment)) >= 1)))),
  CONSTRAINT "sp_goals_goal_kwh_check" CHECK (goal_kwh > (0)::numeric),
  CONSTRAINT "sp_goals_goal_revenue_check" CHECK (goal_revenue >= (0)::numeric),
  CONSTRAINT "sp_goals_close_by_check" CHECK ((close_by >= month) AND (close_by < (month + '1 mon'::interval))),
  CONSTRAINT "sp_goals_note_check" CHECK (length(note) <= 300)
);
CREATE INDEX "sp_goals_lead_id_idx" ON "sp_goals" ("lead_id");
-- create index "sp_goals_warranty_id_idx" to table: "sp_goals"
CREATE INDEX "sp_goals_warranty_id_idx" ON "sp_goals" ("warranty_id");
COMMENT ON TABLE "sp_goals" IS 'A goal on one of the salesperson''s leads for a month: kWh, revenue before GST, close-by date in the month (KAN-146). Changes only while the month''s plan is a draft or sent back. KAN-263: set from battery models (lines: pack, chemistry, V, Ah, quantity as chosen) and the warranty sold; kWh and price-list revenue worked out from them. Goals without lines had their kWh typed. KAN-273: added_status = a goal added after the plan was approved (waiting, approved or declined by the admin, with the reason in added_comment); null = part of the plan. Waiting and declined goals do not count and can still change.';
-- enable row-level security for "sp_goals" table
ALTER TABLE "sp_goals" ENABLE ROW LEVEL SECURITY;
