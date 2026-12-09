-- create "organizations" table
CREATE TABLE "organizations" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "code" text NULL,
  "description" text NULL,
  "email" text NULL,
  "phone" text NULL,
  "address_line1" text NULL,
  "address_line2" text NULL,
  "city" text NULL,
  "state" text NULL,
  "postal_code" text NULL,
  "country" text NULL DEFAULT 'IN',
  "is_active" boolean NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "created_by" uuid NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "organizations_code_key" UNIQUE ("code"),
  CONSTRAINT "organizations_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION
);
-- enable row-level security for "organizations" table
ALTER TABLE "organizations" ENABLE ROW LEVEL SECURITY;
