-- atlas:import vs_technicians.sql

-- create "vs_technician_leave" table
CREATE TABLE "vs_technician_leave" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "technician_id" uuid NOT NULL,
  "day" date NOT NULL,
  "portion" text NOT NULL DEFAULT 'full',
  "note" text NULL,
  "set_by" uuid NULL DEFAULT auth.uid(),
  "set_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_technician_leave_day_key" UNIQUE ("technician_id", "day"),
  CONSTRAINT "vs_technician_leave_technician_id_fkey" FOREIGN KEY ("technician_id") REFERENCES "vs_technicians" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_technician_leave_portion_check" CHECK (portion = ANY (ARRAY['full'::text, 'half'::text]))
);
COMMENT ON TABLE "vs_technician_leave" IS 'Leave or absence of a technician on a day, full or half (KAN-111). Recorded by a supervisor.';
ALTER TABLE "vs_technician_leave" ENABLE ROW LEVEL SECURITY;
