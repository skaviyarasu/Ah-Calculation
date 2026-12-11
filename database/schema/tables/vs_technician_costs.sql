-- atlas:import vs_technicians.sql

-- create "vs_technician_costs" table
CREATE TABLE "vs_technician_costs" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "technician_id" uuid NOT NULL,
  "monthly_cost" numeric(12,2) NOT NULL,
  "effective_from" date NOT NULL,
  "note" text NULL,
  "set_by" uuid NULL DEFAULT auth.uid(),
  "set_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_technician_costs_technician_id_fkey" FOREIGN KEY ("technician_id") REFERENCES "vs_technicians" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_technician_costs_monthly_cost_check" CHECK (monthly_cost >= (0)::numeric)
);
CREATE INDEX "vs_technician_costs_technician_idx" ON "vs_technician_costs" ("technician_id", "effective_from", "set_at");
COMMENT ON TABLE "vs_technician_costs" IS 'Technician monthly cost (salary plus benefits, KAN-111). Kept forever: the latest row effective on a day is that day''s cost. Admin and Accounts only.';
ALTER TABLE "vs_technician_costs" ENABLE ROW LEVEL SECURITY;
