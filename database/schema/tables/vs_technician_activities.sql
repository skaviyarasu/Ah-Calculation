-- atlas:import vs_technicians.sql
-- atlas:import vs_non_productive_reasons.sql

-- create "vs_technician_activities" table
CREATE TABLE "vs_technician_activities" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "technician_id" uuid NOT NULL,
  "reason_id" uuid NOT NULL,
  "note" text NULL,
  "started_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "ended_at" timestamptz NULL,
  "created_by" uuid NULL DEFAULT auth.uid(),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_technician_activities_reason_id_fkey" FOREIGN KEY ("reason_id") REFERENCES "vs_non_productive_reasons" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_technician_activities_technician_id_fkey" FOREIGN KEY ("technician_id") REFERENCES "vs_technicians" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_technician_activities_ended_check" CHECK ((ended_at IS NULL) OR (ended_at >= started_at))
);
CREATE UNIQUE INDEX "vs_technician_activities_running_idx" ON "vs_technician_activities" ("technician_id") WHERE (ended_at IS NULL);
CREATE INDEX "vs_technician_activities_started_idx" ON "vs_technician_activities" ("started_at");
COMMENT ON TABLE "vs_technician_activities" IS 'Non-productive time a technician records with a reason (KAN-111). One running per technician; starting a job stage ends it.';
ALTER TABLE "vs_technician_activities" ENABLE ROW LEVEL SECURITY;
