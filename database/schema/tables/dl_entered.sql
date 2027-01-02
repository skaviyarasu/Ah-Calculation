-- atlas:import sm_units.sql
-- atlas:import contacts.sql

-- create "dl_entered" table
CREATE TABLE "dl_entered" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "unit_id" uuid NOT NULL,
  "contact_id" uuid NOT NULL,
  "was_known" boolean NOT NULL,
  "replacement_months" integer NOT NULL,
  "service_months" integer NOT NULL,
  "entered_by" uuid NULL DEFAULT auth.uid(),
  "entered_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "dl_entered_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "sm_units" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "dl_entered_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "dl_entered_entered_by_fkey" FOREIGN KEY ("entered_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "dl_entered_unit_id_key" UNIQUE ("unit_id"),
  CONSTRAINT "dl_entered_warranty_check" CHECK ((replacement_months >= 0) AND (service_months >= 0) AND ((replacement_months + service_months) >= 1) AND ((replacement_months + service_months) <= 240))
);
-- create index "dl_entered_contact_id_idx" to table: "dl_entered"
CREATE INDEX "dl_entered_contact_id_idx" ON "dl_entered" ("contact_id");
-- set comment to table: "dl_entered"
COMMENT ON TABLE "dl_entered" IS 'Dealers: a battery sold to the dealer before the app, loaded by the sales admin by serial number, with its warranty (months of replacement, then of service). was_known = the supermarket already had it as dispatched without a dealer. Read and written only by the dl_ functions.';
-- enable row-level security for "dl_entered" table
ALTER TABLE "dl_entered" ENABLE ROW LEVEL SECURITY;
