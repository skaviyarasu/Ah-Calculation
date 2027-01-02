-- KAN-272: hide a pack for chosen warranty options only. A new table; nothing existing changes, every pack stays
-- sold with every warranty option until the admin hides it. Safe to run before the app is deployed.

CREATE TABLE "sp_warranty_hidden_packs" (
  "warranty_id" uuid NOT NULL,
  "pack_id" uuid NOT NULL,
  "created_by" uuid NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("warranty_id", "pack_id"),
  CONSTRAINT "sp_warranty_hidden_packs_warranty_id_fkey" FOREIGN KEY ("warranty_id") REFERENCES "sp_warranties" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "sp_warranty_hidden_packs_pack_id_fkey" FOREIGN KEY ("pack_id") REFERENCES "sp_packs" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "sp_warranty_hidden_packs_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL
);
CREATE INDEX "sp_warranty_hidden_packs_pack_id_idx" ON "sp_warranty_hidden_packs" ("pack_id");
COMMENT ON TABLE "sp_warranty_hidden_packs" IS 'Packs the admin does not sell with a warranty option (KAN-272): a row hides the pack for that option only; no row = sold with it. sp_packs.active = false hides a pack for every option.';
ALTER TABLE "sp_warranty_hidden_packs" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Warranty hidden packs readable" ON "sp_warranty_hidden_packs" AS PERMISSIVE FOR SELECT TO PUBLIC USING (sp_can('use_price_calculator'::text) OR sp_can('manage_prices'::text));
CREATE POLICY "Warranty hidden packs managed" ON "sp_warranty_hidden_packs" AS PERMISSIVE FOR ALL TO PUBLIC USING (sp_can('manage_prices'::text)) WITH CHECK (sp_can('manage_prices'::text));
