-- create "contacts" table
CREATE TABLE "contacts" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "contact_type" text NOT NULL,
  "company_name" text NULL,
  "contact_name" text NOT NULL,
  "email" text NULL,
  "phone" text NULL,
  "mobile" text NULL,
  "address_line1" text NULL,
  "address_line2" text NULL,
  "city" text NULL,
  "state" text NULL,
  "postal_code" text NULL,
  "country" text NULL DEFAULT 'India',
  "gstin" text NULL,
  "pan" text NULL,
  "credit_limit" numeric NULL DEFAULT 0,
  "payment_terms" text NULL,
  "opening_balance" numeric NULL DEFAULT 0,
  "current_balance" numeric NULL DEFAULT 0,
  "status" text NULL DEFAULT 'active',
  "notes" text NULL,
  "created_by" uuid NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  "updated_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "contacts_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "contacts_contact_type_check" CHECK (contact_type = ANY (ARRAY['customer'::text, 'vendor'::text])),
  CONSTRAINT "contacts_status_check" CHECK (status = ANY (ARRAY['active'::text, 'inactive'::text, 'archived'::text]))
);
-- create index "idx_contacts_email" to table: "contacts"
CREATE INDEX "idx_contacts_email" ON "contacts" ("email");
-- create index "idx_contacts_status" to table: "contacts"
CREATE INDEX "idx_contacts_status" ON "contacts" ("status");
-- create index "idx_contacts_type" to table: "contacts"
CREATE INDEX "idx_contacts_type" ON "contacts" ("contact_type");
-- set comment to table: "contacts"
COMMENT ON TABLE "contacts" IS 'Stores customer and vendor contact information';
-- enable row-level security for "contacts" table
ALTER TABLE "contacts" ENABLE ROW LEVEL SECURITY;
