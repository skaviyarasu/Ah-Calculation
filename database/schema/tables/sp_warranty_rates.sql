-- atlas:import sp_warranties.sql

-- create "sp_warranty_rates" table
CREATE TABLE "sp_warranty_rates" (
  "warranty_id" uuid NOT NULL,
  "chemistry" text NOT NULL,
  "rate_per_wh" numeric(12,4) NOT NULL,
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_by" uuid NULL DEFAULT auth.uid(),
  PRIMARY KEY ("warranty_id", "chemistry"),
  CONSTRAINT "sp_warranty_rates_warranty_id_fkey" FOREIGN KEY ("warranty_id") REFERENCES "sp_warranties" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_warranty_rates_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_warranty_rates_chemistry_check" CHECK (chemistry = ANY (ARRAY['LFP'::text, 'NMC'::text])),
  CONSTRAINT "sp_warranty_rates_rate_per_wh_check" CHECK (rate_per_wh >= (0)::numeric)
);
COMMENT ON TABLE "sp_warranty_rates" IS 'Price per Wh before GST for each warranty option and chemistry, set by the admin (KAN-232). Pack price = V × Ah × rate_per_wh; GST % from sp_rates. Every change goes into sp_rate_history.';
ALTER TABLE "sp_warranty_rates" ENABLE ROW LEVEL SECURITY;
