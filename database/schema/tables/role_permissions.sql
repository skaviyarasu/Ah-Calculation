-- atlas:import role_catalog.sql

-- create "role_permissions" table
CREATE TABLE "role_permissions" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "role" text NOT NULL,
  "permission" text NOT NULL,
  "resource" text NULL,
  "description" text NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "role_permissions_role_permission_resource_key" UNIQUE ("role", "permission", "resource"),
  CONSTRAINT "role_permissions_role_fkey" FOREIGN KEY ("role") REFERENCES "role_catalog" ("role") ON UPDATE CASCADE ON DELETE RESTRICT
);
-- create index "role_permissions_permission_idx" to table: "role_permissions"
CREATE INDEX "role_permissions_permission_idx" ON "role_permissions" ("permission");
-- create index "role_permissions_role_idx" to table: "role_permissions"
CREATE INDEX "role_permissions_role_idx" ON "role_permissions" ("role");
-- set comment to table: "role_permissions"
COMMENT ON TABLE "role_permissions" IS 'Updated to include inventory management permissions';
-- enable row-level security for "role_permissions" table
ALTER TABLE "role_permissions" ENABLE ROW LEVEL SECURITY;
