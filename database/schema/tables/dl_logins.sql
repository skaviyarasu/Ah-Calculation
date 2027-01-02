-- atlas:import contacts.sql

-- create "dl_logins" table
CREATE TABLE "dl_logins" (
  "user_id" uuid NOT NULL,
  "contact_id" uuid NOT NULL,
  "linked_by" uuid NULL DEFAULT auth.uid(),
  "linked_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("user_id"),
  CONSTRAINT "dl_logins_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "dl_logins_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "dl_logins_linked_by_fkey" FOREIGN KEY ("linked_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL
);
-- create index "dl_logins_contact_id_idx" to table: "dl_logins"
CREATE INDEX "dl_logins_contact_id_idx" ON "dl_logins" ("contact_id");
-- set comment to table: "dl_logins"
COMMENT ON TABLE "dl_logins" IS 'Dealers: which dealer (customer list) a login with the Dealer role belongs to. A dealer may have several logins. Read and written only by the dl_ functions.';
-- enable row-level security for "dl_logins" table
ALTER TABLE "dl_logins" ENABLE ROW LEVEL SECURITY;
