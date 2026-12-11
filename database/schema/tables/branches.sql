-- atlas:import organizations.sql

-- create "branches" table
CREATE TABLE "branches" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL,
  "name" text NOT NULL,
  "code" text NULL,
  "email" text NULL,
  "phone" text NULL,
  "address_line1" text NULL,
  "address_line2" text NULL,
  "city" text NULL,
  "state" text NULL,
  "postal_code" text NULL,
  "country" text NULL DEFAULT 'IN',
  "latitude" numeric NULL,
  "longitude" numeric NULL,
  "is_active" boolean NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "created_by" uuid NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "branches_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "branches_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT
);
-- create index "branches_org_code_idx" to table: "branches"
CREATE UNIQUE INDEX "branches_org_code_idx" ON "branches" ("organization_id", "code") WHERE (code IS NOT NULL);
-- create index "branches_org_id_idx" to table: "branches"
CREATE INDEX "branches_org_id_idx" ON "branches" ("organization_id");
-- enable row-level security for "branches" table
ALTER TABLE "branches" ENABLE ROW LEVEL SECURITY;
