-- create "sp_leads" table
CREATE TABLE "sp_leads" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "owner_id" uuid NOT NULL DEFAULT auth.uid(),
  "name" text NOT NULL,
  "phone" text NOT NULL,
  "location" text NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "assigned_by" uuid NULL,
  "assigned_at" timestamptz NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_leads_owner_id_phone_key" UNIQUE ("owner_id", "phone"),
  CONSTRAINT "sp_leads_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_leads_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_leads_name_check" CHECK ((length(btrim(name)) >= 1) AND (length(name) <= 120)),
  CONSTRAINT "sp_leads_phone_check" CHECK (phone ~ '^\+?[0-9]{7,15}$'::text),
  CONSTRAINT "sp_leads_location_check" CHECK (length(location) <= 200)
);
CREATE INDEX "sp_leads_owner_id_idx" ON "sp_leads" ("owner_id");
COMMENT ON TABLE "sp_leads" IS 'A salesperson''s leads: name, phone (digits, optional +), location. Only the owner and the admin can see a lead; the admin may assign it to another salesperson (assigned_by/at) (KAN-141).';
-- enable row-level security for "sp_leads" table
ALTER TABLE "sp_leads" ENABLE ROW LEVEL SECURITY;
