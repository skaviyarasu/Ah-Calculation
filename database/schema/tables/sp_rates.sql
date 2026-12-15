-- create "sp_rates" table
CREATE TABLE "sp_rates" (
  "chemistry" text NOT NULL,
  "rate_per_wh" numeric(12,4) NOT NULL,
  "gst_pct" numeric(5,2) NOT NULL DEFAULT 18,
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_by" uuid NULL DEFAULT auth.uid(),
  PRIMARY KEY ("chemistry"),
  CONSTRAINT "sp_rates_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_rates_chemistry_check" CHECK (chemistry = ANY (ARRAY['LFP'::text, 'NMC'::text])),
  CONSTRAINT "sp_rates_rate_per_wh_check" CHECK (rate_per_wh >= (0)::numeric),
  CONSTRAINT "sp_rates_gst_pct_check" CHECK ((gst_pct >= (0)::numeric) AND (gst_pct <= (100)::numeric))
);
COMMENT ON TABLE "sp_rates" IS 'Price per Wh before GST, and GST %, for each chemistry; the same for every dealer, set by the admin (KAN-139, KAN-140). Pack price = V × Ah × rate_per_wh.';
-- enable row-level security for "sp_rates" table
ALTER TABLE "sp_rates" ENABLE ROW LEVEL SECURITY;
