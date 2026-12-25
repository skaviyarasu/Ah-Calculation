-- atlas:import sp_leads.sql
-- atlas:import mk_expos.sql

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
  "status" text NOT NULL DEFAULT 'new',
  "status_reason" text NULL,
  "status_changed_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "assigned_by" uuid NULL,
  "assigned_at" timestamptz NULL,
  "sales_lead_id" uuid NULL,
  "handed_over_to" uuid NULL,
  "handed_over_by" uuid NULL,
  "handed_over_at" timestamptz NULL,
  "expo_id" uuid NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "mk_expo_leads_owner_id_mobile_key" UNIQUE ("owner_id", "mobile"),
  CONSTRAINT "mk_expo_leads_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mk_expo_leads_sales_lead_id_fkey" FOREIGN KEY ("sales_lead_id") REFERENCES "sp_leads" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "mk_expo_leads_handed_over_to_fkey" FOREIGN KEY ("handed_over_to") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "mk_expo_leads_handed_over_by_fkey" FOREIGN KEY ("handed_over_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "mk_expo_leads_expo_id_fkey" FOREIGN KEY ("expo_id") REFERENCES "mk_expos" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mk_expo_leads_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "mk_expo_leads_event_name_check" CHECK ((length(btrim(event_name)) >= 1) AND (length(event_name) <= 120)),
  CONSTRAINT "mk_expo_leads_name_check" CHECK ((length(btrim(name)) >= 1) AND (length(name) <= 120)),
  CONSTRAINT "mk_expo_leads_mobile_check" CHECK (mobile ~ '^\+?[0-9]{7,15}$'::text),
  CONSTRAINT "mk_expo_leads_segment_check" CHECK (segment = ANY (ARRAY['ev_owner'::text, 'ev_buyer'::text, 'architect'::text, 'contractor_engineer'::text, 'electrician'::text, 'solar'::text])),
  CONSTRAINT "mk_expo_leads_follow_up_how_check" CHECK (follow_up_how = ANY (ARRAY['call'::text, 'whatsapp'::text, 'visit'::text, 'send_quote'::text])),
  CONSTRAINT "mk_expo_leads_follow_up_check" CHECK ((follow_up_on IS NULL) = (follow_up_how IS NULL)),
  CONSTRAINT "mk_expo_leads_notes_check" CHECK (length(notes) <= 1000),
  CONSTRAINT "mk_expo_leads_brand_check" CHECK ((length(btrim(brand)) >= 1) AND (length(brand) <= 60)),
  CONSTRAINT "mk_expo_leads_selling_entity_check" CHECK ((length(btrim(selling_entity)) >= 1) AND (length(selling_entity) <= 60)),
  CONSTRAINT "mk_expo_leads_status_check" CHECK (status = ANY (ARRAY['new'::text, 'contacted'::text, 'interested'::text, 'not_interested'::text, 'converted'::text])),
  CONSTRAINT "mk_expo_leads_status_reason_check" CHECK (((status <> 'not_interested'::text) OR ((status_reason IS NOT NULL) AND (length(btrim(status_reason)) >= 1))) AND ((status_reason IS NULL) OR (length(status_reason) <= 300))),
  CONSTRAINT "mk_expo_leads_closed_check" CHECK ((status <> ALL (ARRAY['not_interested'::text, 'converted'::text])) OR (follow_up_on IS NULL)),
  CONSTRAINT "mk_expo_leads_handed_check" CHECK ((handed_over_at IS NOT NULL) OR ((sales_lead_id IS NULL) AND (handed_over_to IS NULL) AND (handed_over_by IS NULL)))
);
CREATE INDEX "mk_expo_leads_owner_id_idx" ON "mk_expo_leads" ("owner_id");
CREATE INDEX "mk_expo_leads_follow_up_on_idx" ON "mk_expo_leads" ("follow_up_on");
CREATE INDEX "mk_expo_leads_mobile_idx" ON "mk_expo_leads" ("mobile");
CREATE INDEX "mk_expo_leads_sales_lead_id_idx" ON "mk_expo_leads" ("sales_lead_id");
CREATE INDEX "mk_expo_leads_expo_id_idx" ON "mk_expo_leads" ("expo_id");
COMMENT ON TABLE "mk_expo_leads" IS 'Expo leads recorded by the marketing team: expo name, name, mobile (digits, optional +), customer segment (EV owner, EV buyer, architect, contractor/engineer, electrician, solar), next follow-up date + how (both or none), notes; status (new, contacted, interested, not interested with reason, converted; the last two have no next follow-up); brand and selling entity (Genie, Duriyam). A member sees own leads; the marketing admin sees all and may assign them (assigned_by/at) (KAN-226, KAN-227).';
-- enable row-level security for "mk_expo_leads" table
ALTER TABLE "mk_expo_leads" ENABLE ROW LEVEL SECURITY;
