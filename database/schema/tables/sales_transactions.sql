-- atlas:import inventory_items.sql

-- create "sales_transactions" table
CREATE TABLE "sales_transactions" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "item_id" uuid NULL,
  "transaction_date" date NOT NULL DEFAULT CURRENT_DATE,
  "quantity" integer NOT NULL,
  "unit_selling_price" numeric NOT NULL,
  "unit_cost" numeric NOT NULL,
  "total_revenue" numeric NULL GENERATED ALWAYS AS ((quantity)::numeric * unit_selling_price) STORED,
  "total_cogs" numeric NULL GENERATED ALWAYS AS ((quantity)::numeric * unit_cost) STORED,
  "gross_profit" numeric NULL GENERATED ALWAYS AS (((quantity)::numeric * unit_selling_price) - ((quantity)::numeric * unit_cost)) STORED,
  "gross_profit_margin" numeric NULL GENERATED ALWAYS AS (
CASE
    WHEN (((quantity)::numeric * unit_selling_price) > (0)::numeric) THEN (((((quantity)::numeric * unit_selling_price) - ((quantity)::numeric * unit_cost)) / ((quantity)::numeric * unit_selling_price)) * (100)::numeric)
    ELSE (0)::numeric
END) STORED,
  "customer_name" text NULL,
  "invoice_number" text NULL,
  "reference_number" text NULL,
  "notes" text NULL,
  "created_by" uuid NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  "updated_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "sales_transactions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "sales_transactions_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sales_transactions_quantity_check" CHECK (quantity > 0),
  CONSTRAINT "sales_transactions_unit_cost_check" CHECK (unit_cost >= (0)::numeric),
  CONSTRAINT "sales_transactions_unit_selling_price_check" CHECK (unit_selling_price >= (0)::numeric)
);
-- create index "idx_sales_transactions_invoice_number" to table: "sales_transactions"
CREATE INDEX "idx_sales_transactions_invoice_number" ON "sales_transactions" ("invoice_number");
-- create index "idx_sales_transactions_item_id" to table: "sales_transactions"
CREATE INDEX "idx_sales_transactions_item_id" ON "sales_transactions" ("item_id");
-- create index "idx_sales_transactions_transaction_date" to table: "sales_transactions"
CREATE INDEX "idx_sales_transactions_transaction_date" ON "sales_transactions" ("transaction_date");
-- set comment to table: "sales_transactions"
COMMENT ON TABLE "sales_transactions" IS 'Tracks sales transactions with revenue, COGS, and gross profit calculations';
-- enable row-level security for "sales_transactions" table
ALTER TABLE "sales_transactions" ENABLE ROW LEVEL SECURITY;
