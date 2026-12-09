-- atlas:import vs_service_types.sql
-- atlas:import vs_technicians.sql

-- create "vs_technician_service_types" table
CREATE TABLE "vs_technician_service_types" (
  "technician_id" uuid NOT NULL,
  "service_type_id" uuid NOT NULL,
  PRIMARY KEY ("technician_id", "service_type_id"),
  CONSTRAINT "vs_technician_service_types_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "vs_service_types" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_technician_service_types_technician_id_fkey" FOREIGN KEY ("technician_id") REFERENCES "vs_technicians" ("id") ON UPDATE NO ACTION ON DELETE CASCADE
);
-- create index "vs_technician_service_types_type_idx" to table: "vs_technician_service_types"
CREATE INDEX "vs_technician_service_types_type_idx" ON "vs_technician_service_types" ("service_type_id");
-- set comment to table: "vs_technician_service_types"
COMMENT ON TABLE "vs_technician_service_types" IS 'Which service types a technician works on.';
-- enable row-level security for "vs_technician_service_types" table
ALTER TABLE "vs_technician_service_types" ENABLE ROW LEVEL SECURITY;
