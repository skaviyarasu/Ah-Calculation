-- atlas:import inventory_items.sql
-- atlas:import inventory_locations.sql
-- atlas:import inventory_transactions.sql
-- atlas:import vs_component_spares.sql
-- atlas:import vs_job_card_problems.sql
-- atlas:import vs_job_cards.sql

-- create "vs_job_card_spares" table
CREATE TABLE "vs_job_card_spares" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "problem_id" uuid NOT NULL,
  "item_id" uuid NULL,
  "location_id" uuid NULL,
  "quantity" integer NOT NULL,
  "unit_price" numeric NOT NULL DEFAULT 0,
  "amount" numeric NULL GENERATED ALWAYS AS ((quantity)::numeric * unit_price) STORED,
  "inventory_transaction_id" uuid NULL,
  "entered_by" uuid NOT NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "description" text NOT NULL,
  "part_no" text NULL,
  "gst_pct" numeric(5,2) NOT NULL DEFAULT 18,
  "price_list_id" uuid NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_spares_entered_by_fkey" FOREIGN KEY ("entered_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_card_spares_inventory_transaction_id_fkey" FOREIGN KEY ("inventory_transaction_id") REFERENCES "inventory_transactions" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_card_spares_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_card_spares_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_spares_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "inventory_locations" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_card_spares_price_list_id_fkey" FOREIGN KEY ("price_list_id") REFERENCES "vs_component_spares" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_job_card_spares_problem_id_fkey" FOREIGN KEY ("problem_id") REFERENCES "vs_job_card_problems" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_spares_description_check" CHECK (btrim(description) <> ''::text),
  CONSTRAINT "vs_job_card_spares_gst_pct_check" CHECK ((gst_pct >= (0)::numeric) AND (gst_pct <= (100)::numeric)),
  CONSTRAINT "vs_job_card_spares_quantity_check" CHECK (quantity > 0),
  CONSTRAINT "vs_job_card_spares_stock_link_check" CHECK (((item_id IS NULL) AND (location_id IS NULL) AND (inventory_transaction_id IS NULL)) OR ((item_id IS NOT NULL) AND (location_id IS NOT NULL))),
  CONSTRAINT "vs_job_card_spares_unit_price_check" CHECK (unit_price >= (0)::numeric)
);
-- create index "vs_job_card_spares_card_idx" to table: "vs_job_card_spares"
CREATE INDEX "vs_job_card_spares_card_idx" ON "vs_job_card_spares" ("job_card_id");
-- set comment to table: "vs_job_card_spares"
COMMENT ON TABLE "vs_job_card_spares" IS 'Spares used per problem; written only by vs_add_job_card_spare / vs_remove_job_card_spare. Free text; item_id/location_id are set only on spares taken from inventory before KAN-94.';
-- set comment to column: "price_list_id" on table: "vs_job_card_spares"
COMMENT ON COLUMN "vs_job_card_spares"."price_list_id" IS 'Set when a technician fitted the spare from the price list during the repair (KAN-123).';
-- enable row-level security for "vs_job_card_spares" table
ALTER TABLE "vs_job_card_spares" ENABLE ROW LEVEL SECURITY;
