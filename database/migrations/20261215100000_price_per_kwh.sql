-- KAN-139 (requirement change, 15 Dec 2026): one price per kWh (before GST) for LFP and one for NMC,
-- the same for every dealer, and a fixed pack list (voltage, Ah) for each chemistry.
-- Pack price = V × Ah ÷ 1000 × price per kWh. Replaces the per-dealer price per pack of
-- 20261215090000_price_calculator, which is already applied on hosted:
--   * sp_packs keeps its rows; its GST column moves to the chemistry rate (all packs were 18%).
--   * the dealer list, the dealer prices and their history are dropped (no longer used).

-- Packs: GST is now per chemistry (sp_rates).
ALTER TABLE "sp_packs" DROP COLUMN "gst_pct";
COMMENT ON TABLE "sp_packs" IS 'Battery packs the sales team prices, listed per chemistry: nominal voltage and capacity (KAN-139).';

-- Dealer prices are replaced by one price per kWh per chemistry.
DROP TABLE "sp_price_history";
DROP TABLE "sp_dealer_prices";
DROP TABLE "sp_dealers";
DROP FUNCTION "sp_dealer_prices_stamp"();
DROP FUNCTION "sp_dealer_prices_log"();

-- create "sp_rates" table
CREATE TABLE "sp_rates" (
  "chemistry" text NOT NULL,
  "rate_per_kwh" numeric(12,2) NOT NULL,
  "gst_pct" numeric(5,2) NOT NULL DEFAULT 18,
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_by" uuid NULL DEFAULT auth.uid(),
  PRIMARY KEY ("chemistry"),
  CONSTRAINT "sp_rates_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_rates_chemistry_check" CHECK (chemistry = ANY (ARRAY['LFP'::text, 'NMC'::text])),
  CONSTRAINT "sp_rates_rate_per_kwh_check" CHECK (rate_per_kwh >= (0)::numeric),
  CONSTRAINT "sp_rates_gst_pct_check" CHECK ((gst_pct >= (0)::numeric) AND (gst_pct <= (100)::numeric))
);
COMMENT ON TABLE "sp_rates" IS 'Price per kWh before GST, and GST %, for each chemistry; the same for every dealer, set by the admin (KAN-139).';
ALTER TABLE "sp_rates" ENABLE ROW LEVEL SECURITY;

-- create "sp_rate_history" table
CREATE TABLE "sp_rate_history" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "chemistry" text NOT NULL,
  "old_rate" numeric(12,2) NULL,
  "new_rate" numeric(12,2) NULL,
  "old_gst_pct" numeric(5,2) NULL,
  "new_gst_pct" numeric(5,2) NULL,
  "changed_by" uuid NULL,
  "changed_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_rate_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL
);
CREATE INDEX "sp_rate_history_changed_at_idx" ON "sp_rate_history" ("changed_at");
COMMENT ON TABLE "sp_rate_history" IS 'Every change of a chemistry''s price per kWh or GST % (null = not set), written by a trigger (KAN-139).';
ALTER TABLE "sp_rate_history" ENABLE ROW LEVEL SECURITY;

-- create "sp_rates_stamp" function
CREATE FUNCTION "sp_rates_stamp" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := timezone('utc'::text, now());
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;

-- create "sp_rates_log" function
CREATE FUNCTION "sp_rates_log" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO sp_rate_history (chemistry, old_rate, new_rate, old_gst_pct, new_gst_pct, changed_by)
    VALUES (NEW.chemistry, NULL, NEW.rate_per_kwh, NULL, NEW.gst_pct, auth.uid());
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.rate_per_kwh IS DISTINCT FROM OLD.rate_per_kwh OR NEW.gst_pct IS DISTINCT FROM OLD.gst_pct THEN
      INSERT INTO sp_rate_history (chemistry, old_rate, new_rate, old_gst_pct, new_gst_pct, changed_by)
      VALUES (NEW.chemistry, OLD.rate_per_kwh, NEW.rate_per_kwh, OLD.gst_pct, NEW.gst_pct, auth.uid());
    END IF;
  ELSE
    INSERT INTO sp_rate_history (chemistry, old_rate, new_rate, old_gst_pct, new_gst_pct, changed_by)
    VALUES (OLD.chemistry, OLD.rate_per_kwh, NULL, OLD.gst_pct, NULL, auth.uid());
  END IF;
  RETURN NULL;
END;
$$;

-- create triggers on "sp_rates"
CREATE TRIGGER "sp_rates_stamp" BEFORE INSERT OR UPDATE ON "sp_rates" FOR EACH ROW EXECUTE FUNCTION "sp_rates_stamp"();
CREATE TRIGGER "sp_rates_log" AFTER INSERT OR DELETE OR UPDATE ON "sp_rates" FOR EACH ROW EXECUTE FUNCTION "sp_rates_log"();

-- policies: the sales team reads, the admin (manage_prices) changes
CREATE POLICY "Price rates readable" ON "sp_rates" AS PERMISSIVE FOR SELECT TO PUBLIC USING (sp_can('use_price_calculator'::text) OR sp_can('manage_prices'::text));
CREATE POLICY "Price rates managed" ON "sp_rates" AS PERMISSIVE FOR ALL TO PUBLIC USING (sp_can('manage_prices'::text)) WITH CHECK (sp_can('manage_prices'::text));
CREATE POLICY "Rate history readable" ON "sp_rate_history" AS PERMISSIVE FOR SELECT TO PUBLIC USING (sp_can('manage_prices'::text));

-- Role and permission wording for the new design (the Sales role and its users stay).
UPDATE role_catalog SET description = 'Uses the price calculator: LFP and NMC pack prices from the price per kWh, with GST. Cannot change prices.' WHERE role = 'sales';
UPDATE role_permissions SET description = 'Use the price calculator (read packs and prices per kWh)' WHERE permission = 'use_price_calculator' AND resource = 'sales';
UPDATE role_permissions SET description = 'Change the price per kWh and the pack lists' WHERE permission = 'manage_prices' AND resource = 'sales';
