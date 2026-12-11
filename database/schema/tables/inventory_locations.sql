-- atlas:import branches.sql

-- create "inventory_locations" table
CREATE TABLE "inventory_locations" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "branch_id" uuid NULL,
  "name" text NOT NULL,
  "code" text NULL,
  "description" text NULL,
  "is_default" boolean NULL DEFAULT false,
  "created_by" uuid NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "inventory_locations_branch_id_code_key" UNIQUE ("branch_id", "code"),
  CONSTRAINT "inventory_locations_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "inventory_locations_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION
);
-- create index "inventory_locations_branch_idx" to table: "inventory_locations"
CREATE INDEX "inventory_locations_branch_idx" ON "inventory_locations" ("branch_id");
-- enable row-level security for "inventory_locations" table
ALTER TABLE "inventory_locations" ENABLE ROW LEVEL SECURITY;
