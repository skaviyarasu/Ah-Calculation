-- atlas:import vs_job_cards.sql

-- create "vs_job_card_carry_items" table
CREATE TABLE "vs_job_card_carry_items" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "label" text NOT NULL,
  "quantity" integer NOT NULL DEFAULT 1,
  "packed_at" timestamptz NULL,
  "packed_by" uuid NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "created_by" uuid NULL DEFAULT auth.uid(),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_carry_items_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_job_card_carry_items_packed_by_fkey" FOREIGN KEY ("packed_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_carry_items_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_carry_items_label_check" CHECK (btrim(label) <> ''::text),
  CONSTRAINT "vs_job_card_carry_items_quantity_check" CHECK (quantity > 0)
);
-- create index "vs_job_card_carry_items_job_card_idx" to table: "vs_job_card_carry_items"
CREATE INDEX "vs_job_card_carry_items_job_card_idx" ON "vs_job_card_carry_items" ("job_card_id", "created_at");
-- create index "vs_job_card_carry_items_packed_by_idx" to table: "vs_job_card_carry_items"
CREATE INDEX "vs_job_card_carry_items_packed_by_idx" ON "vs_job_card_carry_items" ("packed_by");
-- create index "vs_job_card_carry_items_created_by_idx" to table: "vs_job_card_carry_items"
CREATE INDEX "vs_job_card_carry_items_created_by_idx" ON "vs_job_card_carry_items" ("created_by");
-- set comment to table: "vs_job_card_carry_items"
COMMENT ON TABLE "vs_job_card_carry_items" IS 'Field service: tools and spares the field technician takes to the site, ticked as packed (KAN-127). Changed only with the vs_ carry item functions.';
-- enable row-level security for "vs_job_card_carry_items" table
ALTER TABLE "vs_job_card_carry_items" ENABLE ROW LEVEL SECURITY;
