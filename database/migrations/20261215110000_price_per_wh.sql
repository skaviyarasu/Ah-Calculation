-- KAN-140: the admin prices packs per watt-hour (LFP 11.9, NMC 12.9), not per kWh.
-- Pack price = V × Ah × price per Wh, before GST. Converts KAN-139's per-kWh prices: values ÷ 1000
-- (11,900 per kWh → 11.9 per Wh), so every pack price stays the same. Up to 4 decimals per Wh.
-- The conversion is a column type change (USING), so it fires no trigger and adds no history row.

-- sp_rates: rate_per_kwh → rate_per_wh
ALTER TABLE "sp_rates" DROP CONSTRAINT "sp_rates_rate_per_kwh_check";
ALTER TABLE "sp_rates" RENAME COLUMN "rate_per_kwh" TO "rate_per_wh";
ALTER TABLE "sp_rates" ALTER COLUMN "rate_per_wh" TYPE numeric(12,4) USING (rate_per_wh / 1000);
ALTER TABLE "sp_rates" ADD CONSTRAINT "sp_rates_rate_per_wh_check" CHECK (rate_per_wh >= (0)::numeric);
COMMENT ON TABLE "sp_rates" IS 'Price per Wh before GST, and GST %, for each chemistry; the same for every dealer, set by the admin (KAN-139, KAN-140). Pack price = V × Ah × rate_per_wh.';

-- sp_rate_history: old and new rates in ₹ per Wh too
ALTER TABLE "sp_rate_history" ALTER COLUMN "old_rate" TYPE numeric(12,4) USING (old_rate / 1000);
ALTER TABLE "sp_rate_history" ALTER COLUMN "new_rate" TYPE numeric(12,4) USING (new_rate / 1000);
COMMENT ON TABLE "sp_rate_history" IS 'Every change of a chemistry''s price per Wh or GST % (null = not set), written by a trigger (KAN-139, KAN-140). Rates entered per kWh before KAN-140 were divided by 1000.';

-- history trigger reads the renamed column
CREATE OR REPLACE FUNCTION "sp_rates_log" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO sp_rate_history (chemistry, old_rate, new_rate, old_gst_pct, new_gst_pct, changed_by)
    VALUES (NEW.chemistry, NULL, NEW.rate_per_wh, NULL, NEW.gst_pct, auth.uid());
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.rate_per_wh IS DISTINCT FROM OLD.rate_per_wh OR NEW.gst_pct IS DISTINCT FROM OLD.gst_pct THEN
      INSERT INTO sp_rate_history (chemistry, old_rate, new_rate, old_gst_pct, new_gst_pct, changed_by)
      VALUES (NEW.chemistry, OLD.rate_per_wh, NEW.rate_per_wh, OLD.gst_pct, NEW.gst_pct, auth.uid());
    END IF;
  ELSE
    INSERT INTO sp_rate_history (chemistry, old_rate, new_rate, old_gst_pct, new_gst_pct, changed_by)
    VALUES (OLD.chemistry, OLD.rate_per_wh, NULL, OLD.gst_pct, NULL, auth.uid());
  END IF;
  RETURN NULL;
END;
$$;

-- Role and permission wording
UPDATE role_catalog SET description = 'Uses the price calculator: LFP and NMC pack prices from the price per Wh, with GST. Cannot change prices.' WHERE role = 'sales';
UPDATE role_permissions SET description = 'Use the price calculator (read packs and prices per Wh)' WHERE permission = 'use_price_calculator' AND resource = 'sales';
UPDATE role_permissions SET description = 'Change the price per Wh and the pack lists' WHERE permission = 'manage_prices' AND resource = 'sales';
