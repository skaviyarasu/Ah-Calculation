-- atlas:import mf_requests.sql
-- atlas:import sp_packs.sql

-- create "mf_request_lines" table
CREATE TABLE "mf_request_lines" (
  "request_id" uuid NOT NULL,
  "pack_model_id" uuid NOT NULL,
  "quantity" integer NOT NULL,
  PRIMARY KEY ("request_id", "pack_model_id"),
  CONSTRAINT "mf_request_lines_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "mf_requests" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "mf_request_lines_pack_model_id_fkey" FOREIGN KEY ("pack_model_id") REFERENCES "sp_packs" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mf_request_lines_quantity_check" CHECK ((quantity >= 1) AND (quantity <= 500))
);
-- set comment to table: "mf_request_lines"
COMMENT ON TABLE "mf_request_lines" IS 'Batteries of a work order request.';
-- enable row-level security for "mf_request_lines" table
ALTER TABLE "mf_request_lines" ENABLE ROW LEVEL SECURITY;
