-- atlas:import sm_blocks.sql
-- atlas:import sp_packs.sql

-- create "bi_order_prices" table
CREATE TABLE "bi_order_prices" (
  "block_id" uuid NOT NULL,
  "pack_model_id" uuid NOT NULL,
  "unit_price" numeric(12,2) NOT NULL,
  "replacement_months" integer NOT NULL,
  "service_months" integer NOT NULL,
  "set_by" uuid NULL DEFAULT auth.uid(),
  "set_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("block_id", "pack_model_id"),
  CONSTRAINT "bi_order_prices_block_id_fkey" FOREIGN KEY ("block_id") REFERENCES "sm_blocks" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "bi_order_prices_pack_model_id_fkey" FOREIGN KEY ("pack_model_id") REFERENCES "sp_packs" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "bi_order_prices_set_by_fkey" FOREIGN KEY ("set_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "bi_order_prices_unit_price_check" CHECK (unit_price > (0)::numeric),
  CONSTRAINT "bi_order_prices_warranty_check" CHECK ((replacement_months >= 0) AND (service_months >= 0) AND ((replacement_months + service_months) >= 1) AND ((replacement_months + service_months) <= 240))
);
-- set comment to table: "bi_order_prices"
COMMENT ON TABLE "bi_order_prices" IS 'Billing: price of one battery before GST and its warranty (months of replacement, then months of service, from the day of sale to the user) that the salesperson agreed for a supermarket order. Not readable by production; read and written only by the bi_ functions.';
-- enable row-level security for "bi_order_prices" table
ALTER TABLE "bi_order_prices" ENABLE ROW LEVEL SECURITY;
