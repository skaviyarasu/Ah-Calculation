-- create "sp_leads" table
CREATE TABLE "sp_leads" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "owner_id" uuid NOT NULL DEFAULT auth.uid(),
  "name" text NOT NULL,
  "phone" text NOT NULL,
  "location" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "assigned_by" uuid NULL,
  "assigned_at" timestamptz NULL,
  "company" text NULL,
  "latitude" numeric(9,6) NULL,
  "longitude" numeric(9,6) NULL,
  "map_link" text NULL,
  "lead_type" text NOT NULL DEFAULT 'end_customer',
  "stage" text NOT NULL DEFAULT 'lead',
  "lost_reason" text NULL,
  "expected_close" date NULL,
  "stage_changed_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "source" text NULL,
  "source_note" text NULL,
  "enquiry_for" text[] NOT NULL DEFAULT ARRAY['battery'::text],
  "enquiry_note" text NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_leads_owner_id_phone_key" UNIQUE ("owner_id", "phone"),
  CONSTRAINT "sp_leads_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_leads_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_leads_name_check" CHECK ((length(btrim(name)) >= 1) AND (length(name) <= 120)),
  CONSTRAINT "sp_leads_phone_check" CHECK (phone ~ '^\+?[0-9]{7,15}$'::text),
  CONSTRAINT "sp_leads_location_check" CHECK ((length(btrim(location)) >= 1) AND (length(location) <= 200)),
  CONSTRAINT "sp_leads_company_check" CHECK (length(company) <= 120),
  CONSTRAINT "sp_leads_lat_lng_check" CHECK (((latitude IS NULL) = (longitude IS NULL)) AND ((latitude IS NULL) OR ((latitude >= ('-90'::integer)::numeric) AND (latitude <= (90)::numeric) AND (longitude >= ('-180'::integer)::numeric) AND (longitude <= (180)::numeric)))),
  CONSTRAINT "sp_leads_map_link_check" CHECK ((map_link ~ '^https?://'::text) AND (length(map_link) <= 500)),
  CONSTRAINT "sp_leads_lead_type_check" CHECK (lead_type = ANY (ARRAY['end_customer'::text, 'dealer'::text])),
  CONSTRAINT "sp_leads_stage_check" CHECK (stage = ANY (ARRAY['lead'::text, 'prospect'::text, 'negotiation'::text, 'customer'::text, 'lost'::text])),
  CONSTRAINT "sp_leads_lost_reason_check" CHECK (((stage <> 'lost'::text) OR ((lost_reason IS NOT NULL) AND (length(btrim(lost_reason)) >= 1))) AND ((lost_reason IS NULL) OR (length(lost_reason) <= 300))),
  CONSTRAINT "sp_leads_expected_close_check" CHECK (expected_close = (date_trunc('month'::text, (expected_close)::timestamp without time zone))::date),
  CONSTRAINT "sp_leads_source_check" CHECK (source = 'expo'::text),
  CONSTRAINT "sp_leads_source_note_check" CHECK (length(source_note) <= 2000),
  CONSTRAINT "sp_leads_enquiry_for_check" CHECK ((cardinality(enquiry_for) >= 1) AND (enquiry_for <@ ARRAY['battery'::text, 'conversion_xl'::text, 'conversion_scooter'::text, 'conversion_bike'::text, 'new_vehicle'::text, 'vehicle_service'::text])),
  CONSTRAINT "sp_leads_enquiry_note_check" CHECK (length(enquiry_note) <= 500)
);
CREATE INDEX "sp_leads_owner_id_idx" ON "sp_leads" ("owner_id");
CREATE INDEX "sp_leads_stage_idx" ON "sp_leads" ("stage");
COMMENT ON TABLE "sp_leads" IS 'A salesperson''s leads: name, optional company, phone (digits, optional +), location (required), optional map location (latitude/longitude, map link); type (end customer or dealer), stage (lead, prospect, negotiation, customer, lost with reason), expected close month (first day); source (expo) and a note from Marketing when handed over; what the lead asks for (enquiry_for: battery, conversion_xl / _scooter / _bike = petrol to electric, new_vehicle, vehicle_service; one or more, default battery) with an optional note (KAN-258). Only the owner and the admin can see a lead; the admin may assign it to another salesperson (assigned_by/at) (KAN-141, KAN-142, KAN-144, KAN-228).';
-- enable row-level security for "sp_leads" table
ALTER TABLE "sp_leads" ENABLE ROW LEVEL SECURITY;
