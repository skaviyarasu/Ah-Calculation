-- create "sp_warranties" table
CREATE TABLE "sp_warranties" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "months" integer NULL,
  "terms" text NULL,
  "is_default" boolean NOT NULL DEFAULT false,
  "active" boolean NOT NULL DEFAULT true,
  "seq" integer NOT NULL DEFAULT 100,
  "created_by" uuid NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_warranties_name_key" UNIQUE ("name"),
  CONSTRAINT "sp_warranties_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_warranties_name_check" CHECK ((length(btrim(name)) >= 1) AND (length(name) <= 60)),
  CONSTRAINT "sp_warranties_months_check" CHECK ((months IS NULL) OR ((months >= 1) AND (months <= 240))),
  CONSTRAINT "sp_warranties_terms_check" CHECK ((terms IS NULL) OR (length(terms) <= 600)),
  CONSTRAINT "sp_warranties_default_active_check" CHECK ((NOT is_default) OR active)
);
CREATE UNIQUE INDEX "sp_warranties_one_default_idx" ON "sp_warranties" ("is_default") WHERE is_default;
COMMENT ON TABLE "sp_warranties" IS 'Warranty options the sales team prices by (KAN-232): name, months (optional), terms printed on the price list; one default (the Price calculator and pipeline estimates use it); retired (active = false), never deleted.';
ALTER TABLE "sp_warranties" ENABLE ROW LEVEL SECURITY;
