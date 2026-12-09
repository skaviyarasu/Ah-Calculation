-- create "vs_vehicles" table
CREATE TABLE "vs_vehicles" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "registration_type" text NOT NULL DEFAULT 'registered',
  "reg_no" text NULL,
  "chassis_no" text NULL,
  "make_model" text NULL,
  "notes" text NULL,
  "created_by" uuid NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_vehicles_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_vehicles_number_check" CHECK (((registration_type = 'registered'::text) AND (reg_no IS NOT NULL)) OR ((registration_type = 'unregistered'::text) AND (reg_no IS NULL) AND (chassis_no IS NOT NULL))),
  CONSTRAINT "vs_vehicles_registration_type_check" CHECK (registration_type = ANY (ARRAY['registered'::text, 'unregistered'::text]))
);
-- create index "vs_vehicles_chassis_no_key" to table: "vs_vehicles"
CREATE UNIQUE INDEX "vs_vehicles_chassis_no_key" ON "vs_vehicles" ("chassis_no") WHERE (chassis_no IS NOT NULL);
-- create index "vs_vehicles_reg_no_key" to table: "vs_vehicles"
CREATE UNIQUE INDEX "vs_vehicles_reg_no_key" ON "vs_vehicles" ("reg_no") WHERE (reg_no IS NOT NULL);
-- set comment to table: "vs_vehicles"
COMMENT ON TABLE "vs_vehicles" IS 'Vehicles: registered (RTO number) or unregistered (chassis number); numbers stored upper case without spaces or dashes.';
-- enable row-level security for "vs_vehicles" table
ALTER TABLE "vs_vehicles" ENABLE ROW LEVEL SECURITY;
