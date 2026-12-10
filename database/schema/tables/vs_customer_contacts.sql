-- atlas:import vs_job_cards.sql

-- create "vs_customer_contacts" table
CREATE TABLE "vs_customer_contacts" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "contacted_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "channel" text NOT NULL,
  "reached" boolean NOT NULL,
  "note" text NOT NULL,
  "contacted_by" uuid NULL DEFAULT auth.uid(),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_customer_contacts_contacted_by_fkey" FOREIGN KEY ("contacted_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_customer_contacts_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_customer_contacts_channel_check" CHECK (channel = ANY (ARRAY['phone'::text, 'whatsapp'::text, 'sms'::text, 'email'::text, 'in_person'::text])),
  CONSTRAINT "vs_customer_contacts_note_check" CHECK (btrim(note) <> ''::text)
);
-- create index "vs_customer_contacts_card_idx" to table: "vs_customer_contacts"
CREATE INDEX "vs_customer_contacts_card_idx" ON "vs_customer_contacts" ("job_card_id", "contacted_at");
-- set comment to table: "vs_customer_contacts"
COMMENT ON TABLE "vs_customer_contacts" IS 'Contacts with the customer about a job card (plan slips, delays). Written only by vs_log_customer_contact.';
-- enable row-level security for "vs_customer_contacts" table
ALTER TABLE "vs_customer_contacts" ENABLE ROW LEVEL SECURITY;
