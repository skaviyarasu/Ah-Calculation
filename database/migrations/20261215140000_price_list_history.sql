-- KAN-143: every price list shared or downloaded is kept against its lead, as it was sent: the lead's
-- details, each battery with its price per Wh, price, GST and price with GST, who made it, when, and the
-- date it is valid until (7 days). An old price list can be sent again as it was (resent_from).
-- Visible with the lead (own leads; the admin all). History cannot be changed or deleted, only added to;
-- deleting a lead removes its price lists.

-- create "sp_price_lists" table
CREATE TABLE "sp_price_lists" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "lead_id" uuid NOT NULL,
  "made_by" uuid NULL DEFAULT auth.uid(),
  "made_by_name" text NOT NULL,
  "made_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "list_date" date NOT NULL,
  "valid_until" date NOT NULL,
  "sent_how" text NOT NULL,
  "resent_from" uuid NULL,
  "lead_name" text NOT NULL,
  "lead_company" text NULL,
  "lead_phone" text NOT NULL,
  "lead_location" text NULL,
  "lines" jsonb NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_price_lists_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "sp_leads" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "sp_price_lists_made_by_fkey" FOREIGN KEY ("made_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_price_lists_resent_from_fkey" FOREIGN KEY ("resent_from") REFERENCES "sp_price_lists" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_price_lists_sent_how_check" CHECK (sent_how = ANY (ARRAY['shared'::text, 'downloaded'::text])),
  CONSTRAINT "sp_price_lists_valid_until_check" CHECK (valid_until >= list_date),
  CONSTRAINT "sp_price_lists_lines_check" CHECK ((jsonb_typeof(lines) = 'array'::text) AND (jsonb_array_length(lines) >= 1))
);
CREATE INDEX "sp_price_lists_lead_id_made_at_idx" ON "sp_price_lists" ("lead_id", "made_at");
CREATE INDEX "sp_price_lists_made_at_idx" ON "sp_price_lists" ("made_at");
COMMENT ON TABLE "sp_price_lists" IS 'Price lists shared or downloaded for a lead, as sent (lead details and battery lines with prices), valid until list_date + 7 days; resent_from = an older price list sent again. Add-only (KAN-143).';
ALTER TABLE "sp_price_lists" ENABLE ROW LEVEL SECURITY;

-- create policy "Price lists of own leads readable"
CREATE POLICY "Price lists of own leads readable" ON "sp_price_lists" AS PERMISSIVE FOR SELECT TO PUBLIC USING (EXISTS (SELECT 1 FROM sp_leads l WHERE l.id = sp_price_lists.lead_id));
-- create policy "Price lists of own leads added"
CREATE POLICY "Price lists of own leads added" ON "sp_price_lists" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((made_by = auth.uid()) AND (EXISTS (SELECT 1 FROM sp_leads l WHERE l.id = sp_price_lists.lead_id)));
