-- atlas:import sp_leads.sql

-- create "sp_lead_stage_log" table
CREATE TABLE "sp_lead_stage_log" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "lead_id" uuid NOT NULL,
  "from_stage" text NULL,
  "to_stage" text NOT NULL,
  "lost_reason" text NULL,
  "changed_by" uuid NULL DEFAULT auth.uid(),
  "changed_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_lead_stage_log_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "sp_leads" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "sp_lead_stage_log_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL
);
CREATE INDEX "sp_lead_stage_log_lead_id_changed_at_idx" ON "sp_lead_stage_log" ("lead_id", "changed_at");
COMMENT ON TABLE "sp_lead_stage_log" IS 'Every stage a lead entered (from_stage null = the lead was added), who and when; written by a trigger, add-only (KAN-144).';
-- enable row-level security for "sp_lead_stage_log" table
ALTER TABLE "sp_lead_stage_log" ENABLE ROW LEVEL SECURITY;
