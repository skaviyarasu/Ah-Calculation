-- atlas:import vs_job_cards.sql

-- create "vs_job_card_phase_log" table
CREATE TABLE "vs_job_card_phase_log" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "phase" text NOT NULL,
  "entered_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "left_at" timestamptz NULL,
  "entered_by" uuid NULL DEFAULT auth.uid(),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_phase_log_entered_by_fkey" FOREIGN KEY ("entered_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_phase_log_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_job_card_phase_log_left_after_entered" CHECK ((left_at IS NULL) OR (left_at >= entered_at)),
  CONSTRAINT "vs_job_card_phase_log_phase_check" CHECK (phase = ANY (ARRAY['inspection'::text, 'quotation'::text, 'planning'::text, 'scheduled'::text, 'in_service'::text]))
);
-- create index "vs_job_card_phase_log_card_idx" to table: "vs_job_card_phase_log"
CREATE INDEX "vs_job_card_phase_log_card_idx" ON "vs_job_card_phase_log" ("job_card_id", "entered_at");
-- create index "vs_job_card_phase_log_open_idx" to table: "vs_job_card_phase_log"
CREATE UNIQUE INDEX "vs_job_card_phase_log_open_idx" ON "vs_job_card_phase_log" ("job_card_id") WHERE (left_at IS NULL);
-- set comment to table: "vs_job_card_phase_log"
COMMENT ON TABLE "vs_job_card_phase_log" IS 'When an open job card entered and left each phase. Written only by vs_job_cards_track_phase (no write policies).';
-- enable row-level security for "vs_job_card_phase_log" table
ALTER TABLE "vs_job_card_phase_log" ENABLE ROW LEVEL SECURITY;
