-- create "role_catalog" table
CREATE TABLE "role_catalog" (
  "role" text NOT NULL,
  "label" text NOT NULL,
  "description" text NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "created_by" uuid NULL,
  PRIMARY KEY ("role"),
  CONSTRAINT "role_catalog_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION
);
-- enable row-level security for "role_catalog" table
ALTER TABLE "role_catalog" ENABLE ROW LEVEL SECURITY;
