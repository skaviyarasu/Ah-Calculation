-- atlas:import vs_job_cards.sql
-- atlas:import vs_waiting_reasons.sql

-- create "vs_job_card_waits" table
CREATE TABLE "vs_job_card_waits" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "reason_id" uuid NOT NULL,
  "note" text NULL,
  "started_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "ended_at" timestamptz NULL,
  "created_by" uuid NULL DEFAULT auth.uid(),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_waits_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_waits_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_job_card_waits_reason_id_fkey" FOREIGN KEY ("reason_id") REFERENCES "vs_waiting_reasons" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_job_card_waits_ended_check" CHECK ((ended_at IS NULL) OR (ended_at >= started_at))
);
-- create index "vs_job_card_waits_card_idx" to table: "vs_job_card_waits"
CREATE INDEX "vs_job_card_waits_card_idx" ON "vs_job_card_waits" ("job_card_id");
-- create index "vs_job_card_waits_created_by_idx" to table: "vs_job_card_waits"
CREATE INDEX "vs_job_card_waits_created_by_idx" ON "vs_job_card_waits" ("created_by");
-- create index "vs_job_card_waits_open_idx" to table: "vs_job_card_waits"
CREATE UNIQUE INDEX "vs_job_card_waits_open_idx" ON "vs_job_card_waits" ("job_card_id") WHERE (ended_at IS NULL);
-- create index "vs_job_card_waits_reason_idx" to table: "vs_job_card_waits"
CREATE INDEX "vs_job_card_waits_reason_idx" ON "vs_job_card_waits" ("reason_id");
-- set comment to table: "vs_job_card_waits"
COMMENT ON TABLE "vs_job_card_waits" IS 'Recorded waiting periods of open job cards; written only by vs_set_waiting_reason and ended when work starts or the card leaves Open.';
-- enable row-level security for "vs_job_card_waits" table
ALTER TABLE "vs_job_card_waits" ENABLE ROW LEVEL SECURITY;
