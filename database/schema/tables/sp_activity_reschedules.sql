-- atlas:import sp_activities.sql

-- create "sp_activity_reschedules" table
CREATE TABLE "sp_activity_reschedules" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "activity_id" uuid NOT NULL,
  "owner_id" uuid NOT NULL,
  "old_due_on" date NOT NULL,
  "new_due_on" date NOT NULL,
  "reason" text NOT NULL,
  "changed_by" uuid NULL,
  "changed_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_activity_reschedules_activity_id_fkey" FOREIGN KEY ("activity_id") REFERENCES "sp_activities" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "sp_activity_reschedules_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL
);
CREATE INDEX "sp_activity_reschedules_activity_id_idx" ON "sp_activity_reschedules" ("activity_id");
COMMENT ON TABLE "sp_activity_reschedules" IS 'Every move of an activity''s due date with the reason, written by a trigger, add-only (KAN-147).';
-- enable row-level security for "sp_activity_reschedules" table
ALTER TABLE "sp_activity_reschedules" ENABLE ROW LEVEL SECURITY;
