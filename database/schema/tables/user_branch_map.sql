-- atlas:import branches.sql

-- create "user_branch_map" table
CREATE TABLE "user_branch_map" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL,
  "branch_id" uuid NOT NULL,
  "is_primary" boolean NULL DEFAULT false,
  "assigned_by" uuid NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "user_branch_map_user_id_branch_id_key" UNIQUE ("user_id", "branch_id"),
  CONSTRAINT "user_branch_map_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "user_branch_map_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "user_branch_map_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE CASCADE
);
-- create index "user_branch_map_branch_idx" to table: "user_branch_map"
CREATE INDEX "user_branch_map_branch_idx" ON "user_branch_map" ("branch_id");
-- create index "user_branch_map_user_idx" to table: "user_branch_map"
CREATE INDEX "user_branch_map_user_idx" ON "user_branch_map" ("user_id");
-- enable row-level security for "user_branch_map" table
ALTER TABLE "user_branch_map" ENABLE ROW LEVEL SECURITY;
