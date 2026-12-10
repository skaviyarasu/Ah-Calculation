-- atlas:import branches.sql

-- create "vs_shop_calendars" table
CREATE TABLE "vs_shop_calendars" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "branch_id" uuid NULL,
  "time_zone" text NOT NULL DEFAULT 'Asia/Kolkata',
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_shop_calendars_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches" ("id") ON UPDATE NO ACTION ON DELETE CASCADE
);
-- create index "vs_shop_calendars_branch_key" to table: "vs_shop_calendars"
CREATE UNIQUE INDEX "vs_shop_calendars_branch_key" ON "vs_shop_calendars" ("branch_id") NULLS NOT DISTINCT;
-- set comment to table: "vs_shop_calendars"
COMMENT ON TABLE "vs_shop_calendars" IS 'Shop calendars: branch_id NULL is the default for all branches; a branch calendar replaces it for that branch.';
-- enable row-level security for "vs_shop_calendars" table
ALTER TABLE "vs_shop_calendars" ENABLE ROW LEVEL SECURITY;
