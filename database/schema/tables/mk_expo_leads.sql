-- create "mk_expo_leads" table
CREATE TABLE "mk_expo_leads" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "owner_id" uuid NOT NULL DEFAULT auth.uid(),
  "event_name" text NOT NULL,
  "name" text NOT NULL,
  "mobile" text NOT NULL,
  "segment" text NOT NULL,
  "follow_up_on" date NULL,
  "follow_up_how" text NULL,
  "notes" text NULL,
  "brand" text NOT NULL DEFAULT 'Genie',
  "selling_entity" text NOT NULL DEFAULT 'Duriyam',
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "mk_expo_leads_owner_id_mobile_key" UNIQUE ("owner_id", "mobile"),
  CONSTRAINT "mk_expo_leads_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mk_expo_leads_event_name_check" CHECK ((length(btrim(event_name)) >= 1) AND (length(event_name) <= 120)),
  CONSTRAINT "mk_expo_leads_name_check" CHECK ((length(btrim(name)) >= 1) AND (length(name) <= 120)),
  CONSTRAINT "mk_expo_leads_mobile_check" CHECK (mobile ~ '^\+?[0-9]{7,15}$'::text),
  CONSTRAINT "mk_expo_leads_segment_check" CHECK (segment = ANY (ARRAY['ev_owner'::text, 'ev_buyer'::text, 'architect'::text, 'contractor_engineer'::text, 'electrician'::text])),
  CONSTRAINT "mk_expo_leads_follow_up_how_check" CHECK (follow_up_how = ANY (ARRAY['call'::text, 'whatsapp'::text, 'visit'::text, 'send_quote'::text])),
  CONSTRAINT "mk_expo_leads_follow_up_check" CHECK ((follow_up_on IS NULL) = (follow_up_how IS NULL)),
  CONSTRAINT "mk_expo_leads_notes_check" CHECK (length(notes) <= 1000),
  CONSTRAINT "mk_expo_leads_brand_check" CHECK ((length(btrim(brand)) >= 1) AND (length(brand) <= 60)),
  CONSTRAINT "mk_expo_leads_selling_entity_check" CHECK ((length(btrim(selling_entity)) >= 1) AND (length(selling_entity) <= 60))
);
CREATE INDEX "mk_expo_leads_owner_id_idx" ON "mk_expo_leads" ("owner_id");
CREATE INDEX "mk_expo_leads_follow_up_on_idx" ON "mk_expo_leads" ("follow_up_on");
COMMENT ON TABLE "mk_expo_leads" IS 'Expo leads recorded by the marketing team: expo name, name, mobile (digits, optional +), customer segment (EV owner, EV buyer, architect, contractor/engineer, electrician), follow-up date + how (both or none), notes; brand and selling entity (Genie, Duriyam). A member sees own leads; the marketing admin sees all (KAN-226).';
-- enable row-level security for "mk_expo_leads" table
ALTER TABLE "mk_expo_leads" ENABLE ROW LEVEL SECURITY;
