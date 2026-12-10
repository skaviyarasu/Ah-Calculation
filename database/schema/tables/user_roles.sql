-- atlas:import role_catalog.sql

-- create "user_roles" table
CREATE TABLE "user_roles" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL,
  "role" text NOT NULL DEFAULT 'user',
  "assigned_by" uuid NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "user_roles_user_id_role_key" UNIQUE ("user_id", "role"),
  CONSTRAINT "user_roles_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "user_roles_role_fkey" FOREIGN KEY ("role") REFERENCES "role_catalog" ("role") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE CASCADE
);
-- create index "user_roles_role_idx" to table: "user_roles"
CREATE INDEX "user_roles_role_idx" ON "user_roles" ("role");
-- create index "user_roles_user_id_idx" to table: "user_roles"
CREATE INDEX "user_roles_user_id_idx" ON "user_roles" ("user_id");
-- enable row-level security for "user_roles" table
ALTER TABLE "user_roles" ENABLE ROW LEVEL SECURITY;
