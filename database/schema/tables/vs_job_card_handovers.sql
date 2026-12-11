-- atlas:import vs_job_cards.sql

-- create "vs_job_card_handovers" table
CREATE TABLE "vs_job_card_handovers" (
  "job_card_id" uuid NOT NULL,
  "work_explained" boolean NOT NULL,
  "old_parts_shown" boolean NOT NULL,
  "advice_given" boolean NOT NULL,
  "note" text NULL,
  "recorded_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "recorded_by" uuid NULL DEFAULT auth.uid(),
  PRIMARY KEY ("job_card_id"),
  CONSTRAINT "vs_job_card_handovers_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_job_card_handovers_recorded_by_fkey" FOREIGN KEY ("recorded_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_handovers_note_check" CHECK ((work_explained AND old_parts_shown AND advice_given) OR ((note IS NOT NULL) AND (btrim(note) <> ''::text)))
);
-- create index "vs_job_card_handovers_recorded_by_idx" to table: "vs_job_card_handovers"
CREATE INDEX "vs_job_card_handovers_recorded_by_idx" ON "vs_job_card_handovers" ("recorded_by");
-- set comment to table: "vs_job_card_handovers"
COMMENT ON TABLE "vs_job_card_handovers" IS 'Handover to the customer (KAN-101): work explained, old parts shown, advice given; a "no" needs a note. Required before the delivery is recorded.';
-- enable row-level security for "vs_job_card_handovers" table
ALTER TABLE "vs_job_card_handovers" ENABLE ROW LEVEL SECURITY;
