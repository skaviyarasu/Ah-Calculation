-- atlas:import branches.sql

-- create "service_technicians" table
CREATE TABLE "service_technicians" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "phone" text NULL,
  "branch_id" uuid NULL,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "service_technicians_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches" ("id") ON UPDATE NO ACTION ON DELETE SET NULL
);
-- enable row-level security for "service_technicians" table
ALTER TABLE "service_technicians" ENABLE ROW LEVEL SECURITY;
