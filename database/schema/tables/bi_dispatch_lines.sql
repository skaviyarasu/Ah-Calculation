-- atlas:import bi_dispatches.sql
-- atlas:import sp_packs.sql

-- create "bi_dispatch_lines" table
CREATE TABLE "bi_dispatch_lines" (
  "dispatch_id" uuid NOT NULL,
  "pack_model_id" uuid NOT NULL,
  "quantity" integer NOT NULL,
  "unit_price" numeric(12,2) NULL,
  "replacement_months" integer NULL,
  "service_months" integer NULL,
  "gst_pct" numeric(5,2) NOT NULL,
  PRIMARY KEY ("dispatch_id", "pack_model_id"),
  CONSTRAINT "bi_dispatch_lines_dispatch_id_fkey" FOREIGN KEY ("dispatch_id") REFERENCES "bi_dispatches" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "bi_dispatch_lines_pack_model_id_fkey" FOREIGN KEY ("pack_model_id") REFERENCES "sp_packs" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "bi_dispatch_lines_quantity_check" CHECK (quantity >= 1),
  CONSTRAINT "bi_dispatch_lines_unit_price_check" CHECK (unit_price > (0)::numeric),
  CONSTRAINT "bi_dispatch_lines_warranty_check" CHECK ((replacement_months >= 0) AND (service_months >= 0) AND ((replacement_months + service_months) >= 1) AND ((replacement_months + service_months) <= 240)),
  CONSTRAINT "bi_dispatch_lines_terms_check" CHECK (((unit_price IS NULL) = (replacement_months IS NULL)) AND ((unit_price IS NULL) = (service_months IS NULL))),
  CONSTRAINT "bi_dispatch_lines_gst_pct_check" CHECK ((gst_pct >= (0)::numeric) AND (gst_pct <= (100)::numeric))
);
-- set comment to table: "bi_dispatch_lines"
COMMENT ON TABLE "bi_dispatch_lines" IS 'Billing: batteries of a dispatch per model, with the price of one before GST and its warranty (null = not set yet) and the GST % of the chemistry when they left. Fixed once billed. Read and written only by functions.';
-- enable row-level security for "bi_dispatch_lines" table
ALTER TABLE "bi_dispatch_lines" ENABLE ROW LEVEL SECURITY;
