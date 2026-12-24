-- atlas:import mk_expo_leads.sql

-- create "mk_expo_lead_follow_ups" table
CREATE TABLE "mk_expo_lead_follow_ups" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "lead_id" uuid NOT NULL,
  "recorded_by" uuid NULL DEFAULT auth.uid(),
  "recorded_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "how" text NULL,
  "outcome" text NOT NULL,
  "status_before" text NOT NULL,
  "status_after" text NOT NULL,
  "next_follow_up_on" date NULL,
  "next_follow_up_how" text NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "mk_expo_lead_follow_ups_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "mk_expo_leads" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "mk_expo_lead_follow_ups_recorded_by_fkey" FOREIGN KEY ("recorded_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "mk_expo_lead_follow_ups_how_check" CHECK (how = ANY (ARRAY['call'::text, 'whatsapp'::text, 'visit'::text, 'send_quote'::text])),
  CONSTRAINT "mk_expo_lead_follow_ups_outcome_check" CHECK ((length(btrim(outcome)) >= 1) AND (length(outcome) <= 1000)),
  CONSTRAINT "mk_expo_lead_follow_ups_status_check" CHECK ((status_before = ANY (ARRAY['new'::text, 'contacted'::text, 'interested'::text, 'not_interested'::text, 'converted'::text])) AND (status_after = ANY (ARRAY['new'::text, 'contacted'::text, 'interested'::text, 'not_interested'::text, 'converted'::text]))),
  CONSTRAINT "mk_expo_lead_follow_ups_next_check" CHECK ((next_follow_up_on IS NULL) = (next_follow_up_how IS NULL)),
  CONSTRAINT "mk_expo_lead_follow_ups_next_how_check" CHECK (next_follow_up_how = ANY (ARRAY['call'::text, 'whatsapp'::text, 'visit'::text, 'send_quote'::text]))
);
CREATE INDEX "mk_expo_lead_follow_ups_lead_id_idx" ON "mk_expo_lead_follow_ups" ("lead_id");
COMMENT ON TABLE "mk_expo_lead_follow_ups" IS 'Each follow-up on an expo lead: how it was done (none for a merge note), what happened, status before and after, the next follow-up set. Add-only; visible with the lead (KAN-227).';
-- enable row-level security for "mk_expo_lead_follow_ups" table
ALTER TABLE "mk_expo_lead_follow_ups" ENABLE ROW LEVEL SECURITY;
