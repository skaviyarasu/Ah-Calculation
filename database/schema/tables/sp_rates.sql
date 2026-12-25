-- create "sp_rates" table
CREATE TABLE "sp_rates" (
  "chemistry" text NOT NULL,
  "gst_pct" numeric(5,2) NOT NULL DEFAULT 18,
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_by" uuid NULL DEFAULT auth.uid(),
  PRIMARY KEY ("chemistry"),
  CONSTRAINT "sp_rates_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_rates_chemistry_check" CHECK (chemistry = ANY (ARRAY['LFP'::text, 'NMC'::text])),
  CONSTRAINT "sp_rates_gst_pct_check" CHECK ((gst_pct >= (0)::numeric) AND (gst_pct <= (100)::numeric))
);
COMMENT ON TABLE "sp_rates" IS 'GST % for each chemistry, set by the admin (KAN-139); the price per Wh is per warranty option in sp_warranty_rates (KAN-232).';
-- enable row-level security for "sp_rates" table
ALTER TABLE "sp_rates" ENABLE ROW LEVEL SECURITY;
