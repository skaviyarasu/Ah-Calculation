-- atlas:import vs_job_cards.sql

-- create "vs_job_card_delivery_revisions" table
CREATE TABLE "vs_job_card_delivery_revisions" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "previous_delivery_at" timestamptz NULL,
  "revised_delivery_at" timestamptz NOT NULL,
  "reason" text NOT NULL,
  "revised_by" uuid NOT NULL DEFAULT auth.uid(),
  "revised_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_delivery_revisions_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_job_card_delivery_revisions_revised_by_fkey" FOREIGN KEY ("revised_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION
);
-- create index "vs_job_card_delivery_revisions_card_idx" to table: "vs_job_card_delivery_revisions"
CREATE INDEX "vs_job_card_delivery_revisions_card_idx" ON "vs_job_card_delivery_revisions" ("job_card_id", "revised_at");
-- set comment to table: "vs_job_card_delivery_revisions"
COMMENT ON TABLE "vs_job_card_delivery_revisions" IS 'Every revision of a job card''s expected delivery, with the reason. Written by vs_revise_job_card_delivery().';
-- enable row-level security for "vs_job_card_delivery_revisions" table
ALTER TABLE "vs_job_card_delivery_revisions" ENABLE ROW LEVEL SECURITY;
