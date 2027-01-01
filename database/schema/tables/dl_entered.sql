-- atlas:import sm_units.sql
-- atlas:import contacts.sql

-- create "dl_entered" table
CREATE TABLE "dl_entered" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "unit_id" uuid NOT NULL,
  "contact_id" uuid NOT NULL,
  "was_known" boolean NOT NULL,
  "entered_by" uuid NULL DEFAULT auth.uid(),
  "entered_at" timestamptz NOT NULL DEFAULT now(),
  "accepted_at" timestamptz NULL,
  "rejected_at" timestamptz NULL,
  "checked_by" uuid NULL,
  "reject_reason" text NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "dl_entered_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "sm_units" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "dl_entered_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "dl_entered_entered_by_fkey" FOREIGN KEY ("entered_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "dl_entered_checked_by_fkey" FOREIGN KEY ("checked_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "dl_entered_one_answer_check" CHECK ((accepted_at IS NULL) OR (rejected_at IS NULL)),
  CONSTRAINT "dl_entered_reject_check" CHECK (((rejected_at IS NULL) = (reject_reason IS NULL)) AND (length(reject_reason) <= 500))
);
-- create index "dl_entered_unit_id_key" to table: "dl_entered"
CREATE UNIQUE INDEX "dl_entered_unit_id_key" ON "dl_entered" ("unit_id") WHERE (rejected_at IS NULL);
-- create index "dl_entered_contact_id_idx" to table: "dl_entered"
CREATE INDEX "dl_entered_contact_id_idx" ON "dl_entered" ("contact_id");
-- set comment to table: "dl_entered"
COMMENT ON TABLE "dl_entered" IS 'Dealers: a battery from before the app that the dealer entered by serial number; the sales admin accepts it or not. was_known = the supermarket already had it as dispatched without a dealer. Read and written only by the dl_ functions.';
-- enable row-level security for "dl_entered" table
ALTER TABLE "dl_entered" ENABLE ROW LEVEL SECURITY;
