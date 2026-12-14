-- atlas:import vs_job_cards.sql

-- create "vs_signatures" table
CREATE TABLE "vs_signatures" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "purpose" text NOT NULL,
  "signer_name" text NOT NULL,
  "image" text NOT NULL,
  "signed_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "recorded_by" uuid NULL DEFAULT auth.uid(),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_signatures_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_signatures_recorded_by_fkey" FOREIGN KEY ("recorded_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_signatures_purpose_check" CHECK (purpose = ANY (ARRAY['pick_up'::text, 'quotation_approval'::text, 'field_check'::text, 'handover'::text])),
  CONSTRAINT "vs_signatures_signer_name_check" CHECK (btrim(signer_name) <> ''::text),
  CONSTRAINT "vs_signatures_image_check" CHECK ((image ~~ 'data:image/png;base64,%'::text) AND (length(image) <= 300000))
);
-- create index "vs_signatures_job_card_idx" to table: "vs_signatures"
CREATE INDEX "vs_signatures_job_card_idx" ON "vs_signatures" ("job_card_id", "purpose");
-- create index "vs_signatures_recorded_by_idx" to table: "vs_signatures"
CREATE INDEX "vs_signatures_recorded_by_idx" ON "vs_signatures" ("recorded_by");
-- set comment to table: "vs_signatures"
COMMENT ON TABLE "vs_signatures" IS 'Customer signatures drawn on the phone (PNG data URL), with the name and time: pick-up (KAN-127), quotation approval (KAN-128), field check and handover (KAN-129). Written only by the vs_ functions; never changed.';
-- enable row-level security for "vs_signatures" table
ALTER TABLE "vs_signatures" ENABLE ROW LEVEL SECURITY;
