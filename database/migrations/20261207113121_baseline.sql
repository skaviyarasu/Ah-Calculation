-- Create "bank_accounts" table
CREATE TABLE "bank_accounts" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "account_name" text NOT NULL,
  "account_number" text NULL,
  "bank_name" text NOT NULL,
  "ifsc_code" text NULL,
  "branch_name" text NULL,
  "account_type" text NOT NULL,
  "opening_balance" numeric NULL DEFAULT 0,
  "current_balance" numeric NULL DEFAULT 0,
  "currency" text NULL DEFAULT 'INR',
  "is_active" boolean NULL DEFAULT true,
  "notes" text NULL,
  "created_by" uuid NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  "updated_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "bank_accounts_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "bank_accounts_account_type_check" CHECK (account_type = ANY (ARRAY['savings'::text, 'current'::text, 'credit_card'::text, 'loan'::text, 'other'::text]))
);
-- Set comment to table: "bank_accounts"
COMMENT ON TABLE "bank_accounts" IS 'Stores bank account information';
-- Enable row-level security for "bank_accounts" table
ALTER TABLE "bank_accounts" ENABLE ROW LEVEL SECURITY;
-- Create "user_roles" table
CREATE TABLE "user_roles" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL,
  "role" text NOT NULL DEFAULT 'user',
  "assigned_by" uuid NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "user_roles_user_id_role_key" UNIQUE ("user_id", "role"),
  CONSTRAINT "user_roles_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE CASCADE
);
-- Create index "user_roles_role_idx" to table: "user_roles"
CREATE INDEX "user_roles_role_idx" ON "user_roles" ("role");
-- Create index "user_roles_user_id_idx" to table: "user_roles"
CREATE INDEX "user_roles_user_id_idx" ON "user_roles" ("user_id");
-- Enable row-level security for "user_roles" table
ALTER TABLE "user_roles" ENABLE ROW LEVEL SECURITY;
-- Create policy "Admins and creators can manage bank accounts"
CREATE POLICY "Admins and creators can manage bank accounts" ON "bank_accounts" AS PERMISSIVE FOR ALL TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = ANY (ARRAY['admin'::text, 'creator'::text])))));
-- Create policy "Users can view bank accounts"
CREATE POLICY "Users can view bank accounts" ON "bank_accounts" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
-- Create "bank_reconciliations" table
CREATE TABLE "bank_reconciliations" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "bank_account_id" uuid NULL,
  "statement_date" date NOT NULL,
  "statement_balance" numeric NOT NULL,
  "reconciled_balance" numeric NOT NULL,
  "difference" numeric NULL GENERATED ALWAYS AS (statement_balance - reconciled_balance) STORED,
  "notes" text NULL,
  "created_by" uuid NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "bank_reconciliations_bank_account_id_fkey" FOREIGN KEY ("bank_account_id") REFERENCES "bank_accounts" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "bank_reconciliations_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION
);
-- Enable row-level security for "bank_reconciliations" table
ALTER TABLE "bank_reconciliations" ENABLE ROW LEVEL SECURITY;
-- Create policy "Admins and creators can manage bank reconciliations"
CREATE POLICY "Admins and creators can manage bank reconciliations" ON "bank_reconciliations" AS PERMISSIVE FOR ALL TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = ANY (ARRAY['admin'::text, 'creator'::text])))));
-- Create policy "Users can view bank reconciliations"
CREATE POLICY "Users can view bank reconciliations" ON "bank_reconciliations" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
-- Create "contacts" table
CREATE TABLE "contacts" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "contact_type" text NOT NULL,
  "company_name" text NULL,
  "contact_name" text NOT NULL,
  "email" text NULL,
  "phone" text NULL,
  "mobile" text NULL,
  "address_line1" text NULL,
  "address_line2" text NULL,
  "city" text NULL,
  "state" text NULL,
  "postal_code" text NULL,
  "country" text NULL DEFAULT 'India',
  "gstin" text NULL,
  "pan" text NULL,
  "credit_limit" numeric NULL DEFAULT 0,
  "payment_terms" text NULL,
  "opening_balance" numeric NULL DEFAULT 0,
  "current_balance" numeric NULL DEFAULT 0,
  "status" text NULL DEFAULT 'active',
  "notes" text NULL,
  "created_by" uuid NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  "updated_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "contacts_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "contacts_contact_type_check" CHECK (contact_type = ANY (ARRAY['customer'::text, 'vendor'::text])),
  CONSTRAINT "contacts_status_check" CHECK (status = ANY (ARRAY['active'::text, 'inactive'::text, 'archived'::text]))
);
-- Create index "idx_contacts_email" to table: "contacts"
CREATE INDEX "idx_contacts_email" ON "contacts" ("email");
-- Create index "idx_contacts_status" to table: "contacts"
CREATE INDEX "idx_contacts_status" ON "contacts" ("status");
-- Create index "idx_contacts_type" to table: "contacts"
CREATE INDEX "idx_contacts_type" ON "contacts" ("contact_type");
-- Set comment to table: "contacts"
COMMENT ON TABLE "contacts" IS 'Stores customer and vendor contact information';
-- Enable row-level security for "contacts" table
ALTER TABLE "contacts" ENABLE ROW LEVEL SECURITY;
-- Create "purchase_orders" table
CREATE TABLE "purchase_orders" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "po_number" text NOT NULL,
  "po_date" date NOT NULL DEFAULT CURRENT_DATE,
  "expected_date" date NULL,
  "vendor_id" uuid NULL,
  "status" text NULL DEFAULT 'draft',
  "subtotal" numeric NULL DEFAULT 0,
  "tax_amount" numeric NULL DEFAULT 0,
  "discount_amount" numeric NULL DEFAULT 0,
  "total_amount" numeric NOT NULL DEFAULT 0,
  "notes" text NULL,
  "terms_and_conditions" text NULL,
  "created_by" uuid NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  "updated_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "purchase_orders_po_number_key" UNIQUE ("po_number"),
  CONSTRAINT "purchase_orders_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "purchase_orders_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "contacts" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "purchase_orders_status_check" CHECK (status = ANY (ARRAY['draft'::text, 'sent'::text, 'acknowledged'::text, 'received'::text, 'cancelled'::text]))
);
-- Create index "idx_purchase_orders_status" to table: "purchase_orders"
CREATE INDEX "idx_purchase_orders_status" ON "purchase_orders" ("status");
-- Create index "idx_purchase_orders_vendor" to table: "purchase_orders"
CREATE INDEX "idx_purchase_orders_vendor" ON "purchase_orders" ("vendor_id");
-- Set comment to table: "purchase_orders"
COMMENT ON TABLE "purchase_orders" IS 'Stores purchase orders from vendors';
-- Enable row-level security for "purchase_orders" table
ALTER TABLE "purchase_orders" ENABLE ROW LEVEL SECURITY;
-- Create "bills" table
CREATE TABLE "bills" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "bill_number" text NOT NULL,
  "bill_date" date NOT NULL DEFAULT CURRENT_DATE,
  "due_date" date NULL,
  "vendor_id" uuid NULL,
  "po_id" uuid NULL,
  "status" text NULL DEFAULT 'draft',
  "subtotal" numeric NULL DEFAULT 0,
  "tax_amount" numeric NULL DEFAULT 0,
  "discount_amount" numeric NULL DEFAULT 0,
  "total_amount" numeric NOT NULL DEFAULT 0,
  "paid_amount" numeric NULL DEFAULT 0,
  "balance_amount" numeric NULL GENERATED ALWAYS AS (total_amount - paid_amount) STORED,
  "currency" text NULL DEFAULT 'INR',
  "notes" text NULL,
  "terms_and_conditions" text NULL,
  "created_by" uuid NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  "updated_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "bills_bill_number_key" UNIQUE ("bill_number"),
  CONSTRAINT "bills_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "bills_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "purchase_orders" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "bills_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "contacts" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "bills_status_check" CHECK (status = ANY (ARRAY['draft'::text, 'received'::text, 'paid'::text, 'partial'::text, 'overdue'::text, 'cancelled'::text]))
);
-- Create index "idx_bills_status" to table: "bills"
CREATE INDEX "idx_bills_status" ON "bills" ("status");
-- Create index "idx_bills_vendor" to table: "bills"
CREATE INDEX "idx_bills_vendor" ON "bills" ("vendor_id");
-- Set comment to table: "bills"
COMMENT ON TABLE "bills" IS 'Stores vendor bills with payment tracking';
-- Enable row-level security for "bills" table
ALTER TABLE "bills" ENABLE ROW LEVEL SECURITY;
-- Create "bill_payments" table
CREATE TABLE "bill_payments" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "bill_id" uuid NULL,
  "payment_date" date NOT NULL DEFAULT CURRENT_DATE,
  "payment_method" text NOT NULL,
  "payment_amount" numeric NOT NULL,
  "bank_account_id" uuid NULL,
  "reference_number" text NULL,
  "notes" text NULL,
  "created_by" uuid NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "bill_payments_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "bills" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "bill_payments_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "bill_payments_payment_amount_check" CHECK (payment_amount > (0)::numeric),
  CONSTRAINT "bill_payments_payment_method_check" CHECK (payment_method = ANY (ARRAY['cash'::text, 'bank_transfer'::text, 'cheque'::text, 'card'::text, 'online'::text, 'other'::text]))
);
-- Create index "idx_bill_payments_bill" to table: "bill_payments"
CREATE INDEX "idx_bill_payments_bill" ON "bill_payments" ("bill_id");
-- Enable row-level security for "bill_payments" table
ALTER TABLE "bill_payments" ENABLE ROW LEVEL SECURITY;
-- Create "tax_rates" table
CREATE TABLE "tax_rates" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "tax_name" text NOT NULL,
  "tax_code" text NOT NULL,
  "tax_rate" numeric NOT NULL,
  "tax_type" text NOT NULL,
  "is_compound" boolean NULL DEFAULT false,
  "is_active" boolean NULL DEFAULT true,
  "description" text NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  "updated_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "tax_rates_tax_code_key" UNIQUE ("tax_code"),
  CONSTRAINT "tax_rates_tax_rate_check" CHECK ((tax_rate >= (0)::numeric) AND (tax_rate <= (100)::numeric)),
  CONSTRAINT "tax_rates_tax_type_check" CHECK (tax_type = ANY (ARRAY['gst'::text, 'cgst'::text, 'sgst'::text, 'igst'::text, 'vat'::text, 'cess'::text, 'other'::text]))
);
-- Create index "idx_tax_rates_active" to table: "tax_rates"
CREATE INDEX "idx_tax_rates_active" ON "tax_rates" ("is_active");
-- Create index "idx_tax_rates_code" to table: "tax_rates"
CREATE INDEX "idx_tax_rates_code" ON "tax_rates" ("tax_code");
-- Set comment to table: "tax_rates"
COMMENT ON TABLE "tax_rates" IS 'Stores tax rate configurations (GST, VAT, etc.)';
-- Enable row-level security for "tax_rates" table
ALTER TABLE "tax_rates" ENABLE ROW LEVEL SECURITY;
-- Create "tax_categories" table
CREATE TABLE "tax_categories" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "category_name" text NOT NULL,
  "description" text NULL,
  "default_tax_rate_id" uuid NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "tax_categories_category_name_key" UNIQUE ("category_name"),
  CONSTRAINT "tax_categories_default_tax_rate_id_fkey" FOREIGN KEY ("default_tax_rate_id") REFERENCES "tax_rates" ("id") ON UPDATE NO ACTION ON DELETE SET NULL
);
-- Enable row-level security for "tax_categories" table
ALTER TABLE "tax_categories" ENABLE ROW LEVEL SECURITY;
-- Create "inventory_items" table
CREATE TABLE "inventory_items" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "item_code" text NOT NULL,
  "item_name" text NOT NULL,
  "description" text NULL,
  "category" text NOT NULL DEFAULT 'battery_cell',
  "unit" text NOT NULL DEFAULT 'pcs',
  "capacity_mah" numeric NULL,
  "voltage" numeric NULL,
  "manufacturer" text NULL,
  "supplier" text NULL,
  "cost_per_unit" numeric NULL,
  "selling_price" numeric NULL,
  "min_stock_level" integer NULL DEFAULT 0,
  "max_stock_level" integer NULL,
  "current_stock" integer NOT NULL DEFAULT 0,
  "location" text NULL,
  "status" text NULL DEFAULT 'active',
  "notes" text NULL,
  "created_by" uuid NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  "updated_at" timestamptz NULL DEFAULT now(),
  "image_url" text NULL,
  "serial_number" text NULL,
  "cost_method" text NULL DEFAULT 'weighted_average',
  "average_cost" numeric NULL DEFAULT 0,
  "total_cost_value" numeric NULL DEFAULT 0,
  "tax_category_id" uuid NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "inventory_items_item_code_key" UNIQUE ("item_code"),
  CONSTRAINT "inventory_items_serial_number_key" UNIQUE ("serial_number"),
  CONSTRAINT "inventory_items_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "inventory_items_tax_category_id_fkey" FOREIGN KEY ("tax_category_id") REFERENCES "tax_categories" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "inventory_items_cost_method_check" CHECK (cost_method = ANY (ARRAY['fifo'::text, 'lifo'::text, 'weighted_average'::text]))
);
-- Create index "idx_inventory_items_category" to table: "inventory_items"
CREATE INDEX "idx_inventory_items_category" ON "inventory_items" ("category");
-- Create index "idx_inventory_items_item_code" to table: "inventory_items"
CREATE INDEX "idx_inventory_items_item_code" ON "inventory_items" ("item_code");
-- Create index "idx_inventory_items_serial_number" to table: "inventory_items"
CREATE INDEX "idx_inventory_items_serial_number" ON "inventory_items" ("serial_number");
-- Create index "idx_inventory_items_status" to table: "inventory_items"
CREATE INDEX "idx_inventory_items_status" ON "inventory_items" ("status");
-- Set comment to table: "inventory_items"
COMMENT ON TABLE "inventory_items" IS 'Stores inventory items including battery cells and components';
-- Set comment to column: "image_url" on table: "inventory_items"
COMMENT ON COLUMN "inventory_items"."image_url" IS 'URL to item image stored in Supabase Storage';
-- Set comment to column: "serial_number" on table: "inventory_items"
COMMENT ON COLUMN "inventory_items"."serial_number" IS 'Unique serial number for 5S tracking (format: INV-YYYYMMDD-XXXX)';
-- Enable row-level security for "inventory_items" table
ALTER TABLE "inventory_items" ENABLE ROW LEVEL SECURITY;
-- Create "sales_transactions" table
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
  CONSTRAINT "sales_transactions_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "sales_transactions_quantity_check" CHECK (quantity > 0),
  CONSTRAINT "sales_transactions_unit_cost_check" CHECK (unit_cost >= (0)::numeric),
  CONSTRAINT "sales_transactions_unit_selling_price_check" CHECK (unit_selling_price >= (0)::numeric)
);
-- Create index "idx_sales_transactions_invoice_number" to table: "sales_transactions"
CREATE INDEX "idx_sales_transactions_invoice_number" ON "sales_transactions" ("invoice_number");
-- Create index "idx_sales_transactions_item_id" to table: "sales_transactions"
CREATE INDEX "idx_sales_transactions_item_id" ON "sales_transactions" ("item_id");
-- Create index "idx_sales_transactions_transaction_date" to table: "sales_transactions"
CREATE INDEX "idx_sales_transactions_transaction_date" ON "sales_transactions" ("transaction_date");
-- Set comment to table: "sales_transactions"
COMMENT ON TABLE "sales_transactions" IS 'Tracks sales transactions with revenue, COGS, and gross profit calculations';
-- Enable row-level security for "sales_transactions" table
ALTER TABLE "sales_transactions" ENABLE ROW LEVEL SECURITY;
-- Create "invoices" table
CREATE TABLE "invoices" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "invoice_number" text NOT NULL,
  "invoice_date" date NOT NULL DEFAULT CURRENT_DATE,
  "due_date" date NULL,
  "customer_id" uuid NULL,
  "sales_transaction_id" uuid NULL,
  "status" text NULL DEFAULT 'draft',
  "subtotal" numeric NULL DEFAULT 0,
  "tax_amount" numeric NULL DEFAULT 0,
  "discount_amount" numeric NULL DEFAULT 0,
  "total_amount" numeric NOT NULL DEFAULT 0,
  "paid_amount" numeric NULL DEFAULT 0,
  "balance_amount" numeric NULL GENERATED ALWAYS AS (total_amount - paid_amount) STORED,
  "currency" text NULL DEFAULT 'INR',
  "notes" text NULL,
  "terms_and_conditions" text NULL,
  "created_by" uuid NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  "updated_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "invoices_invoice_number_key" UNIQUE ("invoice_number"),
  CONSTRAINT "invoices_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "invoices_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "contacts" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "invoices_sales_transaction_id_fkey" FOREIGN KEY ("sales_transaction_id") REFERENCES "sales_transactions" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "invoices_status_check" CHECK (status = ANY (ARRAY['draft'::text, 'sent'::text, 'viewed'::text, 'paid'::text, 'partial'::text, 'overdue'::text, 'cancelled'::text]))
);
-- Create index "idx_invoices_customer" to table: "invoices"
CREATE INDEX "idx_invoices_customer" ON "invoices" ("customer_id");
-- Create index "idx_invoices_date" to table: "invoices"
CREATE INDEX "idx_invoices_date" ON "invoices" ("invoice_date");
-- Create index "idx_invoices_number" to table: "invoices"
CREATE INDEX "idx_invoices_number" ON "invoices" ("invoice_number");
-- Create index "idx_invoices_status" to table: "invoices"
CREATE INDEX "idx_invoices_status" ON "invoices" ("status");
-- Set comment to table: "invoices"
COMMENT ON TABLE "invoices" IS 'Stores sales invoices with payment tracking';
-- Enable row-level security for "invoices" table
ALTER TABLE "invoices" ENABLE ROW LEVEL SECURITY;
-- Create "invoice_payments" table
CREATE TABLE "invoice_payments" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "invoice_id" uuid NULL,
  "payment_date" date NOT NULL DEFAULT CURRENT_DATE,
  "payment_method" text NOT NULL,
  "payment_amount" numeric NOT NULL,
  "bank_account_id" uuid NULL,
  "reference_number" text NULL,
  "notes" text NULL,
  "created_by" uuid NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "invoice_payments_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "invoice_payments_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "invoice_payments_payment_amount_check" CHECK (payment_amount > (0)::numeric),
  CONSTRAINT "invoice_payments_payment_method_check" CHECK (payment_method = ANY (ARRAY['cash'::text, 'bank_transfer'::text, 'cheque'::text, 'card'::text, 'online'::text, 'other'::text]))
);
-- Create index "idx_invoice_payments_date" to table: "invoice_payments"
CREATE INDEX "idx_invoice_payments_date" ON "invoice_payments" ("payment_date");
-- Create index "idx_invoice_payments_invoice" to table: "invoice_payments"
CREATE INDEX "idx_invoice_payments_invoice" ON "invoice_payments" ("invoice_id");
-- Enable row-level security for "invoice_payments" table
ALTER TABLE "invoice_payments" ENABLE ROW LEVEL SECURITY;
-- Create "bank_transactions" table
CREATE TABLE "bank_transactions" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "bank_account_id" uuid NULL,
  "transaction_date" date NOT NULL DEFAULT CURRENT_DATE,
  "transaction_type" text NOT NULL,
  "amount" numeric NOT NULL,
  "balance_after" numeric NULL,
  "description" text NULL,
  "reference_number" text NULL,
  "category" text NULL,
  "invoice_payment_id" uuid NULL,
  "bill_payment_id" uuid NULL,
  "is_reconciled" boolean NULL DEFAULT false,
  "reconciled_at" timestamptz NULL,
  "reconciled_by" uuid NULL,
  "notes" text NULL,
  "created_by" uuid NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "bank_transactions_bank_account_id_fkey" FOREIGN KEY ("bank_account_id") REFERENCES "bank_accounts" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "bank_transactions_bill_payment_id_fkey" FOREIGN KEY ("bill_payment_id") REFERENCES "bill_payments" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "bank_transactions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "bank_transactions_invoice_payment_id_fkey" FOREIGN KEY ("invoice_payment_id") REFERENCES "invoice_payments" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "bank_transactions_reconciled_by_fkey" FOREIGN KEY ("reconciled_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "bank_transactions_transaction_type_check" CHECK (transaction_type = ANY (ARRAY['deposit'::text, 'withdrawal'::text, 'transfer'::text, 'fee'::text, 'interest'::text, 'other'::text]))
);
-- Create index "idx_bank_transactions_account" to table: "bank_transactions"
CREATE INDEX "idx_bank_transactions_account" ON "bank_transactions" ("bank_account_id");
-- Create index "idx_bank_transactions_date" to table: "bank_transactions"
CREATE INDEX "idx_bank_transactions_date" ON "bank_transactions" ("transaction_date");
-- Create index "idx_bank_transactions_reconciled" to table: "bank_transactions"
CREATE INDEX "idx_bank_transactions_reconciled" ON "bank_transactions" ("is_reconciled");
-- Set comment to table: "bank_transactions"
COMMENT ON TABLE "bank_transactions" IS 'Tracks all bank transactions';
-- Enable row-level security for "bank_transactions" table
ALTER TABLE "bank_transactions" ENABLE ROW LEVEL SECURITY;
-- Create policy "Authenticated users can manage bank transactions"
CREATE POLICY "Authenticated users can manage bank transactions" ON "bank_transactions" AS PERMISSIVE FOR ALL TO PUBLIC USING (auth.role() = 'authenticated'::text);
-- Create policy "Users can view bank transactions"
CREATE POLICY "Users can view bank transactions" ON "bank_transactions" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
-- Create "battery_optimization_jobs" table
CREATE TABLE "battery_optimization_jobs" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL,
  "serial_number" text NOT NULL,
  "customer_name" text NULL,
  "job_card" text NULL,
  "job_date" date NULL,
  "battery_spec" text NULL,
  "series_count" integer NOT NULL DEFAULT 13,
  "parallel_count" integer NOT NULL DEFAULT 7,
  "tolerance" integer NOT NULL DEFAULT 20,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "status" text NOT NULL DEFAULT 'draft',
  "verified_by" uuid NULL,
  "verification_notes" text NULL,
  "verified_at" timestamptz NULL,
  "cell_data" jsonb NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "battery_optimization_jobs_serial_number_key" UNIQUE ("serial_number"),
  CONSTRAINT "battery_optimization_jobs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "battery_optimization_jobs_verified_by_fkey" FOREIGN KEY ("verified_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "battery_optimization_jobs_status_check" CHECK (status = ANY (ARRAY['draft'::text, 'pending_review'::text, 'needs_modification'::text, 'approved'::text, 'rejected'::text]))
);
-- Create index "battery_optimization_jobs_cell_data_idx" to table: "battery_optimization_jobs"
CREATE INDEX "battery_optimization_jobs_cell_data_idx" ON "battery_optimization_jobs" USING GIN ("cell_data");
-- Create index "battery_optimization_jobs_created_at_idx" to table: "battery_optimization_jobs"
CREATE INDEX "battery_optimization_jobs_created_at_idx" ON "battery_optimization_jobs" ("created_at" DESC);
-- Create index "battery_optimization_jobs_serial_number_idx" to table: "battery_optimization_jobs"
CREATE INDEX "battery_optimization_jobs_serial_number_idx" ON "battery_optimization_jobs" ("serial_number");
-- Create index "battery_optimization_jobs_status_idx" to table: "battery_optimization_jobs"
CREATE INDEX "battery_optimization_jobs_status_idx" ON "battery_optimization_jobs" ("status");
-- Create index "battery_optimization_jobs_user_id_idx" to table: "battery_optimization_jobs"
CREATE INDEX "battery_optimization_jobs_user_id_idx" ON "battery_optimization_jobs" ("user_id");
-- Create index "battery_optimization_jobs_verified_by_idx" to table: "battery_optimization_jobs"
CREATE INDEX "battery_optimization_jobs_verified_by_idx" ON "battery_optimization_jobs" ("verified_by");
-- Set comment to column: "cell_data" on table: "battery_optimization_jobs"
COMMENT ON COLUMN "battery_optimization_jobs"."cell_data" IS 'Stores entire cell grid as JSONB: {"grid": [{"row": 0, "cells": [{"ah": 100, "v": 3.2}, ...]}, ...]}';
-- Enable row-level security for "battery_optimization_jobs" table
ALTER TABLE "battery_optimization_jobs" ENABLE ROW LEVEL SECURITY;
-- Create "battery_cell_capacities" table
CREATE TABLE "battery_cell_capacities" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "optimization_job_id" uuid NOT NULL,
  "series_index" integer NOT NULL,
  "parallel_index" integer NOT NULL,
  "capacity_mah" numeric NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "voltage" numeric NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "battery_cell_capacities_optimization_job_id_fkey" FOREIGN KEY ("optimization_job_id") REFERENCES "battery_optimization_jobs" ("id") ON UPDATE NO ACTION ON DELETE CASCADE
);
-- Create index "battery_cell_capacities_job_id_idx" to table: "battery_cell_capacities"
CREATE INDEX "battery_cell_capacities_job_id_idx" ON "battery_cell_capacities" ("optimization_job_id");
-- Create index "battery_cell_capacities_position_idx" to table: "battery_cell_capacities"
CREATE INDEX "battery_cell_capacities_position_idx" ON "battery_cell_capacities" ("series_index", "parallel_index");
-- Set comment to column: "voltage" on table: "battery_cell_capacities"
COMMENT ON COLUMN "battery_cell_capacities"."voltage" IS 'Recorded cell voltage (volts) for each AH measurement.';
-- Enable row-level security for "battery_cell_capacities" table
ALTER TABLE "battery_cell_capacities" ENABLE ROW LEVEL SECURITY;
-- Create policy "Users can delete own cell capacities"
CREATE POLICY "Users can delete own cell capacities" ON "battery_cell_capacities" AS PERMISSIVE FOR DELETE TO PUBLIC USING (EXISTS ( SELECT 1
   FROM battery_optimization_jobs
  WHERE ((battery_optimization_jobs.id = battery_cell_capacities.optimization_job_id) AND (battery_optimization_jobs.user_id = auth.uid()))));
-- Create policy "Users can insert own cell capacities"
CREATE POLICY "Users can insert own cell capacities" ON "battery_cell_capacities" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (EXISTS ( SELECT 1
   FROM battery_optimization_jobs
  WHERE ((battery_optimization_jobs.id = battery_cell_capacities.optimization_job_id) AND (battery_optimization_jobs.user_id = auth.uid()))));
-- Create policy "Users can update own cell capacities"
CREATE POLICY "Users can update own cell capacities" ON "battery_cell_capacities" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (EXISTS ( SELECT 1
   FROM battery_optimization_jobs
  WHERE ((battery_optimization_jobs.id = battery_cell_capacities.optimization_job_id) AND (battery_optimization_jobs.user_id = auth.uid()))));
-- Create policy "Users can view own cell capacities"
CREATE POLICY "Users can view own cell capacities" ON "battery_cell_capacities" AS PERMISSIVE FOR SELECT TO PUBLIC USING (EXISTS ( SELECT 1
   FROM battery_optimization_jobs
  WHERE ((battery_optimization_jobs.id = battery_cell_capacities.optimization_job_id) AND (battery_optimization_jobs.user_id = auth.uid()))));
-- Create "is_current_user_admin" function
CREATE FUNCTION "is_current_user_admin" () RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM user_roles 
    WHERE user_id = auth.uid() 
    AND role = 'admin'
  );
END;
$$;
-- Create policy "Admins can delete all jobs"
CREATE POLICY "Admins can delete all jobs" ON "battery_optimization_jobs" AS PERMISSIVE FOR DELETE TO PUBLIC USING (is_current_user_admin());
-- Create policy "Admins can edit all jobs"
CREATE POLICY "Admins can edit all jobs" ON "battery_optimization_jobs" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (is_current_user_admin());
-- Create policy "Admins can view all jobs"
CREATE POLICY "Admins can view all jobs" ON "battery_optimization_jobs" AS PERMISSIVE FOR SELECT TO PUBLIC USING (is_current_user_admin());
-- Create "user_has_role" function
CREATE FUNCTION "user_has_role" ("check_user_id" uuid, "check_role" text) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM user_roles 
    WHERE user_id = check_user_id 
    AND role = check_role
  );
END;
$$;
-- Create "current_user_has_role" function
CREATE FUNCTION "current_user_has_role" ("check_role" text) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER AS $$
BEGIN
  RETURN user_has_role(auth.uid(), check_role);
END;
$$;
-- Create policy "Creators can create jobs"
CREATE POLICY "Creators can create jobs" ON "battery_optimization_jobs" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((auth.uid() = user_id) AND (current_user_has_role('creator'::text) OR current_user_has_role('admin'::text)) AND ((status = 'draft'::text) OR current_user_has_role('admin'::text)));
-- Create policy "Creators can delete own draft jobs"
CREATE POLICY "Creators can delete own draft jobs" ON "battery_optimization_jobs" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((auth.uid() = user_id) AND (current_user_has_role('creator'::text) OR current_user_has_role('admin'::text)) AND ((status = 'draft'::text) OR current_user_has_role('admin'::text)));
-- Create policy "Creators can edit own jobs"
CREATE POLICY "Creators can edit own jobs" ON "battery_optimization_jobs" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((auth.uid() = user_id) AND (current_user_has_role('creator'::text) OR current_user_has_role('admin'::text)) AND (current_user_has_role('admin'::text) OR (status = ANY (ARRAY['draft'::text, 'needs_modification'::text]))));
-- Create policy "Creators can view own jobs"
CREATE POLICY "Creators can view own jobs" ON "battery_optimization_jobs" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((auth.uid() = user_id) AND (current_user_has_role('creator'::text) OR current_user_has_role('admin'::text)));
-- Create policy "Users can delete own optimization jobs"
CREATE POLICY "Users can delete own optimization jobs" ON "battery_optimization_jobs" AS PERMISSIVE FOR DELETE TO PUBLIC USING (auth.uid() = user_id);
-- Create policy "Users can insert own optimization jobs"
CREATE POLICY "Users can insert own optimization jobs" ON "battery_optimization_jobs" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (auth.uid() = user_id);
-- Create policy "Users can update own optimization jobs"
CREATE POLICY "Users can update own optimization jobs" ON "battery_optimization_jobs" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (auth.uid() = user_id);
-- Create policy "Users can view own optimization jobs"
CREATE POLICY "Users can view own optimization jobs" ON "battery_optimization_jobs" AS PERMISSIVE FOR SELECT TO PUBLIC USING (auth.uid() = user_id);
-- Create policy "Verifiers can update job status"
CREATE POLICY "Verifiers can update job status" ON "battery_optimization_jobs" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((current_user_has_role('verifier'::text) OR current_user_has_role('admin'::text)) AND (status = 'pending_review'::text)) WITH CHECK ((current_user_has_role('verifier'::text) OR current_user_has_role('admin'::text)) AND (status = ANY (ARRAY['approved'::text, 'rejected'::text, 'needs_modification'::text, 'pending_review'::text])));
-- Create policy "Verifiers can view all jobs"
CREATE POLICY "Verifiers can view all jobs" ON "battery_optimization_jobs" AS PERMISSIVE FOR SELECT TO PUBLIC USING (current_user_has_role('verifier'::text) OR current_user_has_role('admin'::text) OR ((auth.uid() = user_id) AND current_user_has_role('creator'::text)));
-- Create "bill_items" table
CREATE TABLE "bill_items" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "bill_id" uuid NULL,
  "item_id" uuid NULL,
  "description" text NULL,
  "quantity" numeric NOT NULL DEFAULT 1,
  "unit_price" numeric NOT NULL,
  "discount_percent" numeric NULL DEFAULT 0,
  "tax_rate" numeric NULL DEFAULT 0,
  "tax_amount" numeric NULL DEFAULT 0,
  "line_total" numeric NULL GENERATED ALWAYS AS (((quantity * unit_price) * ((1)::numeric - (discount_percent / (100)::numeric))) + tax_amount) STORED,
  "created_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "bill_items_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "bills" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "bill_items_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT
);
-- Enable row-level security for "bill_items" table
ALTER TABLE "bill_items" ENABLE ROW LEVEL SECURITY;
-- Create policy "Authenticated users can manage bill items"
CREATE POLICY "Authenticated users can manage bill items" ON "bill_items" AS PERMISSIVE FOR ALL TO PUBLIC USING (auth.role() = 'authenticated'::text);
-- Create policy "Users can view bill items"
CREATE POLICY "Users can view bill items" ON "bill_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
-- Create policy "Authenticated users can manage bill payments"
CREATE POLICY "Authenticated users can manage bill payments" ON "bill_payments" AS PERMISSIVE FOR ALL TO PUBLIC USING (auth.role() = 'authenticated'::text);
-- Create policy "Users can view bill payments"
CREATE POLICY "Users can view bill payments" ON "bill_payments" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
-- Create policy "Authenticated users can manage bills"
CREATE POLICY "Authenticated users can manage bills" ON "bills" AS PERMISSIVE FOR ALL TO PUBLIC USING (auth.role() = 'authenticated'::text);
-- Create policy "Users can view bills"
CREATE POLICY "Users can view bills" ON "bills" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
-- Create "organizations" table
CREATE TABLE "organizations" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "code" text NULL,
  "description" text NULL,
  "email" text NULL,
  "phone" text NULL,
  "address_line1" text NULL,
  "address_line2" text NULL,
  "city" text NULL,
  "state" text NULL,
  "postal_code" text NULL,
  "country" text NULL DEFAULT 'IN',
  "is_active" boolean NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "created_by" uuid NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "organizations_code_key" UNIQUE ("code"),
  CONSTRAINT "organizations_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION
);
-- Enable row-level security for "organizations" table
ALTER TABLE "organizations" ENABLE ROW LEVEL SECURITY;
-- Create "branches" table
CREATE TABLE "branches" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL,
  "name" text NOT NULL,
  "code" text NULL,
  "email" text NULL,
  "phone" text NULL,
  "address_line1" text NULL,
  "address_line2" text NULL,
  "city" text NULL,
  "state" text NULL,
  "postal_code" text NULL,
  "country" text NULL DEFAULT 'IN',
  "latitude" numeric NULL,
  "longitude" numeric NULL,
  "is_active" boolean NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "created_by" uuid NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "branches_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "branches_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations" ("id") ON UPDATE NO ACTION ON DELETE CASCADE
);
-- Create index "branches_org_code_idx" to table: "branches"
CREATE UNIQUE INDEX "branches_org_code_idx" ON "branches" ("organization_id", "code") WHERE (code IS NOT NULL);
-- Create index "branches_org_id_idx" to table: "branches"
CREATE INDEX "branches_org_id_idx" ON "branches" ("organization_id");
-- Enable row-level security for "branches" table
ALTER TABLE "branches" ENABLE ROW LEVEL SECURITY;
-- Create policy "Admins manage branches"
CREATE POLICY "Admins manage branches" ON "branches" AS PERMISSIVE FOR ALL TO PUBLIC USING (is_current_user_admin());
-- Create policy "Anyone can view branches"
CREATE POLICY "Anyone can view branches" ON "branches" AS PERMISSIVE FOR SELECT TO PUBLIC USING (auth.uid() IS NOT NULL);
-- Create "cell_grouping_devices" table
CREATE TABLE "cell_grouping_devices" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "key_hash" text NOT NULL,
  "name" text NOT NULL,
  "asset_tag" text NULL,
  "mac_address" text NULL,
  "status" text NOT NULL DEFAULT 'pending',
  "user_agent" text NULL,
  "requested_by" uuid NULL DEFAULT auth.uid(),
  "requested_by_email" text NULL,
  "requested_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "decided_by" uuid NULL,
  "decided_by_email" text NULL,
  "decided_at" timestamptz NULL,
  "revoked_by" uuid NULL,
  "revoked_by_email" text NULL,
  "revoked_at" timestamptz NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "cell_grouping_devices_key_hash_key" UNIQUE ("key_hash"),
  CONSTRAINT "cell_grouping_devices_decided_by_fkey" FOREIGN KEY ("decided_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "cell_grouping_devices_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "cell_grouping_devices_revoked_by_fkey" FOREIGN KEY ("revoked_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "cell_grouping_devices_status_check" CHECK (status = ANY (ARRAY['pending'::text, 'active'::text, 'rejected'::text, 'revoked'::text]))
);
-- Set comment to table: "cell_grouping_devices"
COMMENT ON TABLE "cell_grouping_devices" IS 'Devices approved for Group cells (hash of a browser key). Approval switches on with the first approved device. Revoke/reject is final for a key.';
-- Enable row-level security for "cell_grouping_devices" table
ALTER TABLE "cell_grouping_devices" ENABLE ROW LEVEL SECURITY;
-- Create policy "Devices read by admins"
CREATE POLICY "Devices read by admins" ON "cell_grouping_devices" AS PERMISSIVE FOR SELECT TO PUBLIC USING (is_current_user_admin());
-- Create "cell_grouping_office_ips" table
CREATE TABLE "cell_grouping_office_ips" (
  "ip_range" cidr NOT NULL,
  "label" text NULL,
  "created_by" uuid NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("ip_range"),
  CONSTRAINT "cell_grouping_office_ips_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION
);
-- Set comment to table: "cell_grouping_office_ips"
COMMENT ON TABLE "cell_grouping_office_ips" IS 'Public IPs/ranges of the office network. Group cells works only from these (admins exempt). Empty = restriction off.';
-- Enable row-level security for "cell_grouping_office_ips" table
ALTER TABLE "cell_grouping_office_ips" ENABLE ROW LEVEL SECURITY;
-- Create policy "Office IPs managed by admins"
CREATE POLICY "Office IPs managed by admins" ON "cell_grouping_office_ips" AS PERMISSIVE FOR ALL TO PUBLIC USING (is_current_user_admin()) WITH CHECK (is_current_user_admin());
-- Create "role_permissions" table
CREATE TABLE "role_permissions" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "role" text NOT NULL,
  "permission" text NOT NULL,
  "resource" text NULL,
  "description" text NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "role_permissions_role_permission_resource_key" UNIQUE ("role", "permission", "resource")
);
-- Create index "role_permissions_permission_idx" to table: "role_permissions"
CREATE INDEX "role_permissions_permission_idx" ON "role_permissions" ("permission");
-- Create index "role_permissions_role_idx" to table: "role_permissions"
CREATE INDEX "role_permissions_role_idx" ON "role_permissions" ("role");
-- Set comment to table: "role_permissions"
COMMENT ON TABLE "role_permissions" IS 'Updated to include inventory management permissions';
-- Enable row-level security for "role_permissions" table
ALTER TABLE "role_permissions" ENABLE ROW LEVEL SECURITY;
-- Create "current_user_has_any_permission" function
CREATE FUNCTION "current_user_has_any_permission" ("check_permission" text, "check_resource" text DEFAULT NULL::text) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM user_roles ur
    JOIN role_permissions rp ON rp.role = ur.role
    WHERE ur.user_id = auth.uid()
      AND rp.permission = check_permission
      AND (check_resource IS NULL OR rp.resource = check_resource)
  );
END;
$$;
-- Create "cell_grouping_rules" table
CREATE TABLE "cell_grouping_rules" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "chemistry" text NOT NULL,
  "file_name" text NOT NULL,
  "yaml_text" text NOT NULL,
  "uploaded_by" uuid NULL DEFAULT auth.uid(),
  "uploaded_by_email" text NULL,
  "uploaded_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "cell_grouping_rules_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "cell_grouping_rules_chemistry_check" CHECK (length(TRIM(BOTH FROM chemistry)) > 0),
  CONSTRAINT "cell_grouping_rules_yaml_text_check" CHECK (length(yaml_text) > 0)
);
-- Create index "cell_grouping_rules_chemistry_idx" to table: "cell_grouping_rules"
CREATE INDEX "cell_grouping_rules_chemistry_idx" ON "cell_grouping_rules" ("chemistry", "uploaded_at" DESC);
-- Set comment to table: "cell_grouping_rules"
COMMENT ON TABLE "cell_grouping_rules" IS 'Published cell-grouping YAML rules, one row per version; newest per chemistry is active.';
-- Enable row-level security for "cell_grouping_rules" table
ALTER TABLE "cell_grouping_rules" ENABLE ROW LEVEL SECURITY;
-- Create policy "Rules deleted by managers"
CREATE POLICY "Rules deleted by managers" ON "cell_grouping_rules" AS PERMISSIVE FOR DELETE TO PUBLIC USING (is_current_user_admin() OR current_user_has_any_permission('manage_grouping_rules'::text, 'cell_grouping'::text));
-- Create policy "Rules published by managers"
CREATE POLICY "Rules published by managers" ON "cell_grouping_rules" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((is_current_user_admin() OR current_user_has_any_permission('manage_grouping_rules'::text, 'cell_grouping'::text)) AND (uploaded_by = auth.uid()));
-- Create policy "Rules readable by processors and managers"
CREATE POLICY "Rules readable by processors and managers" ON "cell_grouping_rules" AS PERMISSIVE FOR SELECT TO PUBLIC USING (is_current_user_admin());
-- Create "cell_grouping_runs" table
CREATE TABLE "cell_grouping_runs" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "user_id" uuid NOT NULL DEFAULT auth.uid(),
  "user_email" text NULL,
  "chemistry" text NOT NULL,
  "rules_id" uuid NULL,
  "rules_file_name" text NULL,
  "input_kind" text NOT NULL,
  "input_file_name" text NOT NULL,
  "input_file_count" integer NOT NULL DEFAULT 1,
  "input_file_names" text[] NULL,
  "cells_read" integer NULL,
  "cells_removed" integer NOT NULL DEFAULT 0,
  "cells_not_converted" integer NOT NULL DEFAULT 0,
  "cells_grouped" integer NOT NULL,
  "group_counts" jsonb NOT NULL,
  "unassigned_count" integer NOT NULL DEFAULT 0,
  "rejected_count" integer NOT NULL DEFAULT 0,
  "input_path" text NULL,
  "report_path" text NULL,
  "raw_input_path" text NULL,
  "rerun_of" uuid NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "cell_grouping_runs_rerun_of_fkey" FOREIGN KEY ("rerun_of") REFERENCES "cell_grouping_runs" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "cell_grouping_runs_rules_id_fkey" FOREIGN KEY ("rules_id") REFERENCES "cell_grouping_rules" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "cell_grouping_runs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "cell_grouping_runs_input_kind_check" CHECK (input_kind = ANY (ARRAY['machine_export'::text, 'per_cell_reports'::text, 'csv'::text]))
);
-- Create index "cell_grouping_runs_created_idx" to table: "cell_grouping_runs"
CREATE INDEX "cell_grouping_runs_created_idx" ON "cell_grouping_runs" ("created_at" DESC);
-- Create index "cell_grouping_runs_rerun_of_idx" to table: "cell_grouping_runs"
CREATE UNIQUE INDEX "cell_grouping_runs_rerun_of_idx" ON "cell_grouping_runs" ("rerun_of") WHERE (rerun_of IS NOT NULL);
-- Set comment to table: "cell_grouping_runs"
COMMENT ON TABLE "cell_grouping_runs" IS 'Grading history: one row per successful Assign groups. Insert by processors, read by admins, never updated.';
-- Enable row-level security for "cell_grouping_runs" table
ALTER TABLE "cell_grouping_runs" ENABLE ROW LEVEL SECURITY;
-- Create policy "Runs read by admins"
CREATE POLICY "Runs read by admins" ON "cell_grouping_runs" AS PERMISSIVE FOR SELECT TO PUBLIC USING (is_current_user_admin());
-- Create policy "Admins and creators can update contacts"
CREATE POLICY "Admins and creators can update contacts" ON "contacts" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = ANY (ARRAY['admin'::text, 'creator'::text])))));
-- Create policy "Admins can delete contacts"
CREATE POLICY "Admins can delete contacts" ON "contacts" AS PERMISSIVE FOR DELETE TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = 'admin'::text))));
-- Create policy "Authenticated users can insert contacts"
CREATE POLICY "Authenticated users can insert contacts" ON "contacts" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (auth.role() = 'authenticated'::text);
-- Create policy "Users can view contacts"
CREATE POLICY "Users can view contacts" ON "contacts" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
-- Create "estimates" table
CREATE TABLE "estimates" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "estimate_number" text NOT NULL,
  "estimate_date" date NOT NULL DEFAULT CURRENT_DATE,
  "valid_until" date NULL,
  "customer_id" uuid NULL,
  "status" text NULL DEFAULT 'draft',
  "subtotal" numeric NULL DEFAULT 0,
  "tax_amount" numeric NULL DEFAULT 0,
  "discount_amount" numeric NULL DEFAULT 0,
  "total_amount" numeric NOT NULL DEFAULT 0,
  "currency" text NULL DEFAULT 'INR',
  "notes" text NULL,
  "terms_and_conditions" text NULL,
  "converted_to_invoice_id" uuid NULL,
  "created_by" uuid NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  "updated_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "estimates_estimate_number_key" UNIQUE ("estimate_number"),
  CONSTRAINT "estimates_converted_to_invoice_id_fkey" FOREIGN KEY ("converted_to_invoice_id") REFERENCES "invoices" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "estimates_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "estimates_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "contacts" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "estimates_status_check" CHECK (status = ANY (ARRAY['draft'::text, 'sent'::text, 'accepted'::text, 'rejected'::text, 'expired'::text, 'converted'::text]))
);
-- Create index "idx_estimates_customer" to table: "estimates"
CREATE INDEX "idx_estimates_customer" ON "estimates" ("customer_id");
-- Create index "idx_estimates_date" to table: "estimates"
CREATE INDEX "idx_estimates_date" ON "estimates" ("estimate_date");
-- Create index "idx_estimates_number" to table: "estimates"
CREATE INDEX "idx_estimates_number" ON "estimates" ("estimate_number");
-- Create index "idx_estimates_status" to table: "estimates"
CREATE INDEX "idx_estimates_status" ON "estimates" ("status");
-- Enable row-level security for "estimates" table
ALTER TABLE "estimates" ENABLE ROW LEVEL SECURITY;
-- Create "estimate_items" table
CREATE TABLE "estimate_items" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "estimate_id" uuid NULL,
  "item_id" uuid NULL,
  "description" text NULL,
  "quantity" numeric NOT NULL DEFAULT 1,
  "unit_price" numeric NOT NULL,
  "discount_percent" numeric NULL DEFAULT 0,
  "tax_rate" numeric NULL DEFAULT 0,
  "tax_amount" numeric NULL DEFAULT 0,
  "line_total" numeric NULL GENERATED ALWAYS AS (((quantity * unit_price) * ((1)::numeric - (discount_percent / (100)::numeric))) + tax_amount) STORED,
  "created_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "estimate_items_estimate_id_fkey" FOREIGN KEY ("estimate_id") REFERENCES "estimates" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "estimate_items_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT
);
-- Create index "idx_estimate_items_estimate" to table: "estimate_items"
CREATE INDEX "idx_estimate_items_estimate" ON "estimate_items" ("estimate_id");
-- Enable row-level security for "estimate_items" table
ALTER TABLE "estimate_items" ENABLE ROW LEVEL SECURITY;
-- Create policy "Authenticated users can manage estimate items"
CREATE POLICY "Authenticated users can manage estimate items" ON "estimate_items" AS PERMISSIVE FOR ALL TO PUBLIC USING (auth.role() = 'authenticated'::text);
-- Create policy "Users can view estimate items"
CREATE POLICY "Users can view estimate items" ON "estimate_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
-- Create policy "Admins and creators can update estimates"
CREATE POLICY "Admins and creators can update estimates" ON "estimates" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = ANY (ARRAY['admin'::text, 'creator'::text])))));
-- Create policy "Admins can delete estimates"
CREATE POLICY "Admins can delete estimates" ON "estimates" AS PERMISSIVE FOR DELETE TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = 'admin'::text))));
-- Create policy "Authenticated users can insert estimates"
CREATE POLICY "Authenticated users can insert estimates" ON "estimates" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (auth.role() = 'authenticated'::text);
-- Create policy "Users can view estimates"
CREATE POLICY "Users can view estimates" ON "estimates" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
-- Create "inventory_locations" table
CREATE TABLE "inventory_locations" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "branch_id" uuid NULL,
  "name" text NOT NULL,
  "code" text NULL,
  "description" text NULL,
  "is_default" boolean NULL DEFAULT false,
  "created_by" uuid NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "inventory_locations_branch_id_code_key" UNIQUE ("branch_id", "code"),
  CONSTRAINT "inventory_locations_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "inventory_locations_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION
);
-- Create index "inventory_locations_branch_idx" to table: "inventory_locations"
CREATE INDEX "inventory_locations_branch_idx" ON "inventory_locations" ("branch_id");
-- Enable row-level security for "inventory_locations" table
ALTER TABLE "inventory_locations" ENABLE ROW LEVEL SECURITY;
-- Create "goods_receipts" table
CREATE TABLE "goods_receipts" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "purchase_order_id" uuid NULL,
  "branch_id" uuid NULL,
  "location_id" uuid NULL,
  "receipt_number" text NULL,
  "reference_number" text NULL,
  "received_date" date NOT NULL DEFAULT CURRENT_DATE,
  "notes" text NULL,
  "created_by" uuid NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "goods_receipts_receipt_number_key" UNIQUE ("receipt_number"),
  CONSTRAINT "goods_receipts_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "goods_receipts_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "goods_receipts_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "inventory_locations" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "goods_receipts_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders" ("id") ON UPDATE NO ACTION ON DELETE SET NULL
);
-- Enable row-level security for "goods_receipts" table
ALTER TABLE "goods_receipts" ENABLE ROW LEVEL SECURITY;
-- Create "purchase_order_items" table
CREATE TABLE "purchase_order_items" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "po_id" uuid NULL,
  "item_id" uuid NULL,
  "description" text NULL,
  "quantity" numeric NOT NULL DEFAULT 1,
  "unit_price" numeric NOT NULL,
  "discount_percent" numeric NULL DEFAULT 0,
  "tax_rate" numeric NULL DEFAULT 0,
  "tax_amount" numeric NULL DEFAULT 0,
  "line_total" numeric NULL GENERATED ALWAYS AS (((quantity * unit_price) * ((1)::numeric - (discount_percent / (100)::numeric))) + tax_amount) STORED,
  "created_at" timestamptz NULL DEFAULT now(),
  "purchase_order_id" uuid NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "purchase_order_items_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "purchase_order_items_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "purchase_orders" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "purchase_order_items_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders" ("id") ON UPDATE NO ACTION ON DELETE CASCADE
);
-- Create index "purchase_order_items_po_idx" to table: "purchase_order_items"
CREATE INDEX "purchase_order_items_po_idx" ON "purchase_order_items" ("purchase_order_id");
-- Enable row-level security for "purchase_order_items" table
ALTER TABLE "purchase_order_items" ENABLE ROW LEVEL SECURITY;
-- Create "goods_receipt_items" table
CREATE TABLE "goods_receipt_items" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "goods_receipt_id" uuid NOT NULL,
  "purchase_order_item_id" uuid NULL,
  "item_id" uuid NOT NULL,
  "quantity" numeric NOT NULL,
  "unit_price" numeric NULL,
  "batch_code" text NULL,
  "expiry_date" date NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "goods_receipt_items_goods_receipt_id_fkey" FOREIGN KEY ("goods_receipt_id") REFERENCES "goods_receipts" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "goods_receipt_items_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "goods_receipt_items_purchase_order_item_id_fkey" FOREIGN KEY ("purchase_order_item_id") REFERENCES "purchase_order_items" ("id") ON UPDATE NO ACTION ON DELETE SET NULL
);
-- Create index "goods_receipt_items_receipt_idx" to table: "goods_receipt_items"
CREATE INDEX "goods_receipt_items_receipt_idx" ON "goods_receipt_items" ("goods_receipt_id");
-- Enable row-level security for "goods_receipt_items" table
ALTER TABLE "goods_receipt_items" ENABLE ROW LEVEL SECURITY;
-- Create policy "Receipt items are visible"
CREATE POLICY "Receipt items are visible" ON "goods_receipt_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING (auth.uid() IS NOT NULL);
-- Create policy "Receipt items managed by admins"
CREATE POLICY "Receipt items managed by admins" ON "goods_receipt_items" AS PERMISSIVE FOR ALL TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = ANY (ARRAY['admin'::text, 'creator'::text])))));
-- Create policy "Receipts are visible"
CREATE POLICY "Receipts are visible" ON "goods_receipts" AS PERMISSIVE FOR SELECT TO PUBLIC USING (auth.uid() IS NOT NULL);
-- Create policy "Receipts managed by admins"
CREATE POLICY "Receipts managed by admins" ON "goods_receipts" AS PERMISSIVE FOR ALL TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = ANY (ARRAY['admin'::text, 'creator'::text])))));
-- Create "inventory_transactions" table
CREATE TABLE "inventory_transactions" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "item_id" uuid NULL,
  "transaction_type" text NOT NULL,
  "quantity" integer NOT NULL,
  "unit_price" numeric NULL,
  "reference_number" text NULL,
  "reference_type" text NULL,
  "notes" text NULL,
  "created_by" uuid NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  "branch_id" uuid NULL,
  "location_id" uuid NULL,
  "target_location_id" uuid NULL,
  "purchase_order_id" uuid NULL,
  "goods_receipt_id" uuid NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "inventory_transactions_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "inventory_transactions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "inventory_transactions_goods_receipt_id_fkey" FOREIGN KEY ("goods_receipt_id") REFERENCES "goods_receipts" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "inventory_transactions_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "inventory_transactions_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "inventory_locations" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "inventory_transactions_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "inventory_transactions_target_location_id_fkey" FOREIGN KEY ("target_location_id") REFERENCES "inventory_locations" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION
);
-- Create index "idx_inventory_transactions_created_at" to table: "inventory_transactions"
CREATE INDEX "idx_inventory_transactions_created_at" ON "inventory_transactions" ("created_at");
-- Create index "idx_inventory_transactions_item_id" to table: "inventory_transactions"
CREATE INDEX "idx_inventory_transactions_item_id" ON "inventory_transactions" ("item_id");
-- Create index "idx_inventory_transactions_type" to table: "inventory_transactions"
CREATE INDEX "idx_inventory_transactions_type" ON "inventory_transactions" ("transaction_type");
-- Create index "inventory_transactions_branch_idx" to table: "inventory_transactions"
CREATE INDEX "inventory_transactions_branch_idx" ON "inventory_transactions" ("branch_id");
-- Create index "inventory_transactions_location_idx" to table: "inventory_transactions"
CREATE INDEX "inventory_transactions_location_idx" ON "inventory_transactions" ("location_id");
-- Set comment to table: "inventory_transactions"
COMMENT ON TABLE "inventory_transactions" IS 'Tracks all inventory movements (in, out, adjustments)';
-- Enable row-level security for "inventory_transactions" table
ALTER TABLE "inventory_transactions" ENABLE ROW LEVEL SECURITY;
-- Create "inventory_cost_layers" table
CREATE TABLE "inventory_cost_layers" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "item_id" uuid NULL,
  "purchase_transaction_id" uuid NULL,
  "quantity" integer NOT NULL,
  "unit_cost" numeric NOT NULL,
  "remaining_quantity" integer NOT NULL,
  "purchase_date" timestamptz NOT NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "inventory_cost_layers_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "inventory_cost_layers_purchase_transaction_id_fkey" FOREIGN KEY ("purchase_transaction_id") REFERENCES "inventory_transactions" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "inventory_cost_layers_quantity_check" CHECK (quantity > 0),
  CONSTRAINT "inventory_cost_layers_remaining_quantity_check" CHECK (remaining_quantity >= 0),
  CONSTRAINT "inventory_cost_layers_unit_cost_check" CHECK (unit_cost >= (0)::numeric)
);
-- Create index "idx_inventory_cost_layers_item_id" to table: "inventory_cost_layers"
CREATE INDEX "idx_inventory_cost_layers_item_id" ON "inventory_cost_layers" ("item_id");
-- Create index "idx_inventory_cost_layers_purchase_date" to table: "inventory_cost_layers"
CREATE INDEX "idx_inventory_cost_layers_purchase_date" ON "inventory_cost_layers" ("purchase_date");
-- Set comment to table: "inventory_cost_layers"
COMMENT ON TABLE "inventory_cost_layers" IS 'Tracks cost layers for FIFO/LIFO cost allocation methods';
-- Enable row-level security for "inventory_cost_layers" table
ALTER TABLE "inventory_cost_layers" ENABLE ROW LEVEL SECURITY;
-- Create policy "System can manage cost layers"
CREATE POLICY "System can manage cost layers" ON "inventory_cost_layers" AS PERMISSIVE FOR ALL TO PUBLIC USING (auth.role() = 'authenticated'::text);
-- Create policy "Users can view cost layers"
CREATE POLICY "Users can view cost layers" ON "inventory_cost_layers" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
-- Create policy "Admins and creators can update inventory items"
CREATE POLICY "Admins and creators can update inventory items" ON "inventory_items" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = ANY (ARRAY['admin'::text, 'creator'::text])))));
-- Create policy "Authenticated users can insert inventory items"
CREATE POLICY "Authenticated users can insert inventory items" ON "inventory_items" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (true);
-- Create policy "Only admins can delete inventory items"
CREATE POLICY "Only admins can delete inventory items" ON "inventory_items" AS PERMISSIVE FOR DELETE TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = 'admin'::text))));
-- Create policy "Users can view inventory items"
CREATE POLICY "Users can view inventory items" ON "inventory_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
-- Create policy "Locations are visible"
CREATE POLICY "Locations are visible" ON "inventory_locations" AS PERMISSIVE FOR SELECT TO PUBLIC USING (auth.uid() IS NOT NULL);
-- Create policy "Locations managed by admins"
CREATE POLICY "Locations managed by admins" ON "inventory_locations" AS PERMISSIVE FOR ALL TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = ANY (ARRAY['admin'::text, 'creator'::text])))));
-- Create "inventory_stock_levels" table
CREATE TABLE "inventory_stock_levels" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "item_id" uuid NOT NULL,
  "location_id" uuid NOT NULL,
  "quantity" numeric NULL DEFAULT 0,
  "min_stock_level" numeric NULL DEFAULT 0,
  "max_stock_level" numeric NULL,
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "inventory_stock_levels_item_id_location_id_key" UNIQUE ("item_id", "location_id"),
  CONSTRAINT "inventory_stock_levels_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "inventory_stock_levels_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "inventory_locations" ("id") ON UPDATE NO ACTION ON DELETE CASCADE
);
-- Create index "inventory_stock_levels_item_idx" to table: "inventory_stock_levels"
CREATE INDEX "inventory_stock_levels_item_idx" ON "inventory_stock_levels" ("item_id");
-- Create index "inventory_stock_levels_location_idx" to table: "inventory_stock_levels"
CREATE INDEX "inventory_stock_levels_location_idx" ON "inventory_stock_levels" ("location_id");
-- Enable row-level security for "inventory_stock_levels" table
ALTER TABLE "inventory_stock_levels" ENABLE ROW LEVEL SECURITY;
-- Create policy "Stock levels are visible"
CREATE POLICY "Stock levels are visible" ON "inventory_stock_levels" AS PERMISSIVE FOR SELECT TO PUBLIC USING (auth.uid() IS NOT NULL);
-- Create policy "Stock levels managed by admins"
CREATE POLICY "Stock levels managed by admins" ON "inventory_stock_levels" AS PERMISSIVE FOR ALL TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = ANY (ARRAY['admin'::text, 'creator'::text])))));
-- Create "inventory_suppliers" table
CREATE TABLE "inventory_suppliers" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "code" text NULL,
  "contact_name" text NULL,
  "email" text NULL,
  "phone" text NULL,
  "mobile" text NULL,
  "tax_number" text NULL,
  "gstin" text NULL,
  "pan" text NULL,
  "msme_number" text NULL,
  "address" text NULL,
  "city" text NULL,
  "state" text NULL,
  "postal_code" text NULL,
  "country" text NULL DEFAULT 'India',
  "status" text NOT NULL DEFAULT 'active',
  "notes" text NULL,
  "payment_terms" text NULL,
  "credit_limit" numeric NULL,
  "payment_method" text NULL,
  "bank_account_name" text NULL,
  "bank_account_number" text NULL,
  "bank_ifsc" text NULL,
  "bank_branch" text NULL,
  "rating" numeric NULL,
  "last_reviewed_at" timestamptz NULL,
  "created_by" uuid NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "inventory_suppliers_code_key" UNIQUE ("code"),
  CONSTRAINT "inventory_suppliers_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION
);
-- Create index "inventory_suppliers_name_idx" to table: "inventory_suppliers"
CREATE INDEX "inventory_suppliers_name_idx" ON "inventory_suppliers" ("name");
-- Enable row-level security for "inventory_suppliers" table
ALTER TABLE "inventory_suppliers" ENABLE ROW LEVEL SECURITY;
-- Create policy "Suppliers are visible"
CREATE POLICY "Suppliers are visible" ON "inventory_suppliers" AS PERMISSIVE FOR SELECT TO PUBLIC USING (auth.uid() IS NOT NULL);
-- Create policy "Suppliers managed by admins"
CREATE POLICY "Suppliers managed by admins" ON "inventory_suppliers" AS PERMISSIVE FOR ALL TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = ANY (ARRAY['admin'::text, 'creator'::text])))));
-- Create policy "Authenticated users can insert inventory transactions"
CREATE POLICY "Authenticated users can insert inventory transactions" ON "inventory_transactions" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (true);
-- Create policy "Only admins can modify inventory transactions"
CREATE POLICY "Only admins can modify inventory transactions" ON "inventory_transactions" AS PERMISSIVE FOR ALL TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = 'admin'::text))));
-- Create policy "Users can view inventory transactions"
CREATE POLICY "Users can view inventory transactions" ON "inventory_transactions" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
-- Create "invoice_items" table
CREATE TABLE "invoice_items" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "invoice_id" uuid NULL,
  "item_id" uuid NULL,
  "description" text NULL,
  "quantity" numeric NOT NULL DEFAULT 1,
  "unit_price" numeric NOT NULL,
  "discount_percent" numeric NULL DEFAULT 0,
  "tax_rate" numeric NULL DEFAULT 0,
  "tax_amount" numeric NULL DEFAULT 0,
  "line_total" numeric NULL GENERATED ALWAYS AS (((quantity * unit_price) * ((1)::numeric - (discount_percent / (100)::numeric))) + tax_amount) STORED,
  "created_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "invoice_items_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "invoice_items_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT
);
-- Create index "idx_invoice_items_invoice" to table: "invoice_items"
CREATE INDEX "idx_invoice_items_invoice" ON "invoice_items" ("invoice_id");
-- Enable row-level security for "invoice_items" table
ALTER TABLE "invoice_items" ENABLE ROW LEVEL SECURITY;
-- Create policy "Authenticated users can manage invoice items"
CREATE POLICY "Authenticated users can manage invoice items" ON "invoice_items" AS PERMISSIVE FOR ALL TO PUBLIC USING (auth.role() = 'authenticated'::text);
-- Create policy "Users can view invoice items"
CREATE POLICY "Users can view invoice items" ON "invoice_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
-- Create policy "Authenticated users can manage invoice payments"
CREATE POLICY "Authenticated users can manage invoice payments" ON "invoice_payments" AS PERMISSIVE FOR ALL TO PUBLIC USING (auth.role() = 'authenticated'::text);
-- Create policy "Users can view invoice payments"
CREATE POLICY "Users can view invoice payments" ON "invoice_payments" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
-- Create policy "Admins and creators can update invoices"
CREATE POLICY "Admins and creators can update invoices" ON "invoices" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = ANY (ARRAY['admin'::text, 'creator'::text])))));
-- Create policy "Admins can delete invoices"
CREATE POLICY "Admins can delete invoices" ON "invoices" AS PERMISSIVE FOR DELETE TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = 'admin'::text))));
-- Create policy "Authenticated users can insert invoices"
CREATE POLICY "Authenticated users can insert invoices" ON "invoices" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (auth.role() = 'authenticated'::text);
-- Create policy "Users can view invoices"
CREATE POLICY "Users can view invoices" ON "invoices" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
-- Create policy "Admins manage organizations"
CREATE POLICY "Admins manage organizations" ON "organizations" AS PERMISSIVE FOR ALL TO PUBLIC USING (is_current_user_admin());
-- Create policy "Anyone can view organizations"
CREATE POLICY "Anyone can view organizations" ON "organizations" AS PERMISSIVE FOR SELECT TO PUBLIC USING (auth.uid() IS NOT NULL);
-- Create policy "Authenticated users can manage purchase order items"
CREATE POLICY "Authenticated users can manage purchase order items" ON "purchase_order_items" AS PERMISSIVE FOR ALL TO PUBLIC USING (auth.role() = 'authenticated'::text);
-- Create policy "PO items are visible"
CREATE POLICY "PO items are visible" ON "purchase_order_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING (auth.uid() IS NOT NULL);
-- Create policy "PO items managed by admins"
CREATE POLICY "PO items managed by admins" ON "purchase_order_items" AS PERMISSIVE FOR ALL TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = ANY (ARRAY['admin'::text, 'creator'::text])))));
-- Create policy "Users can view purchase order items"
CREATE POLICY "Users can view purchase order items" ON "purchase_order_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
-- Create policy "Authenticated users can manage purchase orders"
CREATE POLICY "Authenticated users can manage purchase orders" ON "purchase_orders" AS PERMISSIVE FOR ALL TO PUBLIC USING (auth.role() = 'authenticated'::text);
-- Create policy "POs are visible"
CREATE POLICY "POs are visible" ON "purchase_orders" AS PERMISSIVE FOR SELECT TO PUBLIC USING (auth.uid() IS NOT NULL);
-- Create policy "POs managed by admins"
CREATE POLICY "POs managed by admins" ON "purchase_orders" AS PERMISSIVE FOR ALL TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = ANY (ARRAY['admin'::text, 'creator'::text])))));
-- Create policy "Users can view purchase orders"
CREATE POLICY "Users can view purchase orders" ON "purchase_orders" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
-- Create "role_catalog" table
CREATE TABLE "role_catalog" (
  "role" text NOT NULL,
  "label" text NOT NULL,
  "description" text NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "created_by" uuid NULL,
  PRIMARY KEY ("role"),
  CONSTRAINT "role_catalog_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION
);
-- Enable row-level security for "role_catalog" table
ALTER TABLE "role_catalog" ENABLE ROW LEVEL SECURITY;
-- Create policy "Admins manage role catalog"
CREATE POLICY "Admins manage role catalog" ON "role_catalog" AS PERMISSIVE FOR ALL TO PUBLIC USING (is_current_user_admin());
-- Create policy "Anyone can view role catalog"
CREATE POLICY "Anyone can view role catalog" ON "role_catalog" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
-- Create policy "Admins can manage permissions"
CREATE POLICY "Admins can manage permissions" ON "role_permissions" AS PERMISSIVE FOR ALL TO PUBLIC USING (is_current_user_admin());
-- Create policy "Anyone can view role permissions"
CREATE POLICY "Anyone can view role permissions" ON "role_permissions" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
-- Create policy "Admins and creators can update sales transactions"
CREATE POLICY "Admins and creators can update sales transactions" ON "sales_transactions" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = ANY (ARRAY['admin'::text, 'creator'::text])))));
-- Create policy "Admins can delete sales transactions"
CREATE POLICY "Admins can delete sales transactions" ON "sales_transactions" AS PERMISSIVE FOR DELETE TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = 'admin'::text))));
-- Create policy "Authenticated users can insert sales transactions"
CREATE POLICY "Authenticated users can insert sales transactions" ON "sales_transactions" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (auth.role() = 'authenticated'::text);
-- Create policy "Users can view sales transactions"
CREATE POLICY "Users can view sales transactions" ON "sales_transactions" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
-- Create policy "Admins can manage tax categories"
CREATE POLICY "Admins can manage tax categories" ON "tax_categories" AS PERMISSIVE FOR ALL TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = 'admin'::text))));
-- Create policy "Users can view tax categories"
CREATE POLICY "Users can view tax categories" ON "tax_categories" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
-- Create policy "Admins can manage tax rates"
CREATE POLICY "Admins can manage tax rates" ON "tax_rates" AS PERMISSIVE FOR ALL TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = 'admin'::text))));
-- Create policy "Users can view tax rates"
CREATE POLICY "Users can view tax rates" ON "tax_rates" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
-- Create "user_branch_map" table
CREATE TABLE "user_branch_map" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL,
  "branch_id" uuid NOT NULL,
  "is_primary" boolean NULL DEFAULT false,
  "assigned_by" uuid NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "user_branch_map_user_id_branch_id_key" UNIQUE ("user_id", "branch_id"),
  CONSTRAINT "user_branch_map_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "user_branch_map_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "user_branch_map_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE CASCADE
);
-- Create index "user_branch_map_branch_idx" to table: "user_branch_map"
CREATE INDEX "user_branch_map_branch_idx" ON "user_branch_map" ("branch_id");
-- Create index "user_branch_map_user_idx" to table: "user_branch_map"
CREATE INDEX "user_branch_map_user_idx" ON "user_branch_map" ("user_id");
-- Enable row-level security for "user_branch_map" table
ALTER TABLE "user_branch_map" ENABLE ROW LEVEL SECURITY;
-- Create policy "Admins can delete branch map"
CREATE POLICY "Admins can delete branch map" ON "user_branch_map" AS PERMISSIVE FOR DELETE TO PUBLIC USING (is_current_user_admin());
-- Create policy "Admins manage branch map"
CREATE POLICY "Admins manage branch map" ON "user_branch_map" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (is_current_user_admin());
-- Create policy "Admins view all branch map"
CREATE POLICY "Admins view all branch map" ON "user_branch_map" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((auth.uid() = user_id) OR is_current_user_admin());
-- Create policy "Users can insert own branch map"
CREATE POLICY "Users can insert own branch map" ON "user_branch_map" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (auth.uid() = user_id);
-- Create policy "Users view own branch map"
CREATE POLICY "Users view own branch map" ON "user_branch_map" AS PERMISSIVE FOR SELECT TO PUBLIC USING (auth.uid() = user_id);
-- Create policy "Admins can delete roles"
CREATE POLICY "Admins can delete roles" ON "user_roles" AS PERMISSIVE FOR DELETE TO PUBLIC USING (is_current_user_admin());
-- Create policy "Admins can insert roles"
CREATE POLICY "Admins can insert roles" ON "user_roles" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (is_current_user_admin());
-- Create policy "Admins can update roles"
CREATE POLICY "Admins can update roles" ON "user_roles" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (is_current_user_admin());
-- Create policy "Admins can view all roles"
CREATE POLICY "Admins can view all roles" ON "user_roles" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((auth.uid() = user_id) OR is_current_user_admin());
-- Create policy "Users can view own role"
CREATE POLICY "Users can view own role" ON "user_roles" AS PERMISSIVE FOR SELECT TO PUBLIC USING (auth.uid() = user_id);
-- Create "update_bank_account_balance" function
CREATE FUNCTION "update_bank_account_balance" () RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  current_bal NUMERIC;
BEGIN
  -- Calculate current balance
  SELECT COALESCE(opening_balance, 0) + COALESCE((
    SELECT SUM(
      CASE 
        WHEN transaction_type IN ('deposit', 'interest') THEN amount
        WHEN transaction_type IN ('withdrawal', 'fee') THEN -amount
        ELSE 0
      END
    )
    FROM bank_transactions
    WHERE bank_account_id = NEW.bank_account_id
  ), 0)
  INTO current_bal
  FROM bank_accounts
  WHERE id = NEW.bank_account_id;
  
  -- Update bank account balance
  UPDATE bank_accounts
  SET current_balance = current_bal,
      updated_at = NOW()
  WHERE id = NEW.bank_account_id;
  
  -- Update transaction balance_after
  UPDATE bank_transactions
  SET balance_after = current_bal
  WHERE id = NEW.id;
  
  RETURN NEW;
END;
$$;
-- Create trigger "trigger_update_bank_account_balance"
CREATE TRIGGER "trigger_update_bank_account_balance" AFTER INSERT OR UPDATE ON "bank_transactions" FOR EACH ROW EXECUTE FUNCTION "update_bank_account_balance"();
-- Create "update_updated_at_column" function
CREATE FUNCTION "update_updated_at_column" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = TIMEZONE('utc'::text, NOW());
  RETURN NEW;
END;
$$;
-- Create trigger "update_battery_optimization_jobs_updated_at"
CREATE TRIGGER "update_battery_optimization_jobs_updated_at" BEFORE UPDATE ON "battery_optimization_jobs" FOR EACH ROW EXECUTE FUNCTION "update_updated_at_column"();
-- Create "update_bill_totals" function
CREATE FUNCTION "update_bill_totals" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE bills
  SET 
    subtotal = COALESCE((
      SELECT SUM(quantity * unit_price * (1 - discount_percent / 100))
      FROM bill_items
      WHERE bill_id = COALESCE(NEW.bill_id, OLD.bill_id)
    ), 0),
    tax_amount = COALESCE((
      SELECT SUM(tax_amount)
      FROM bill_items
      WHERE bill_id = COALESCE(NEW.bill_id, OLD.bill_id)
    ), 0),
    total_amount = COALESCE((
      SELECT SUM(line_total)
      FROM bill_items
      WHERE bill_id = COALESCE(NEW.bill_id, OLD.bill_id)
    ), 0),
    updated_at = NOW()
  WHERE id = COALESCE(NEW.bill_id, OLD.bill_id);
  
  RETURN COALESCE(NEW, OLD);
END;
$$;
-- Create trigger "trigger_update_bill_totals"
CREATE TRIGGER "trigger_update_bill_totals" AFTER DELETE OR INSERT OR UPDATE ON "bill_items" FOR EACH ROW EXECUTE FUNCTION "update_bill_totals"();
-- Create "update_bill_paid_amount" function
CREATE FUNCTION "update_bill_paid_amount" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE bills
  SET 
    paid_amount = COALESCE((
      SELECT SUM(payment_amount)
      FROM bill_payments
      WHERE bill_id = COALESCE(NEW.bill_id, OLD.bill_id)
    ), 0),
    status = CASE
      WHEN COALESCE((
        SELECT SUM(payment_amount)
        FROM bill_payments
        WHERE bill_id = COALESCE(NEW.bill_id, OLD.bill_id)
      ), 0) >= total_amount THEN 'paid'
      WHEN COALESCE((
        SELECT SUM(payment_amount)
        FROM bill_payments
        WHERE bill_id = COALESCE(NEW.bill_id, OLD.bill_id)
      ), 0) > 0 THEN 'partial'
      WHEN due_date < CURRENT_DATE AND status != 'paid' THEN 'overdue'
      ELSE status
    END,
    updated_at = NOW()
  WHERE id = COALESCE(NEW.bill_id, OLD.bill_id);
  
  RETURN COALESCE(NEW, OLD);
END;
$$;
-- Create trigger "trigger_update_bill_paid_amount"
CREATE TRIGGER "trigger_update_bill_paid_amount" AFTER DELETE OR INSERT OR UPDATE ON "bill_payments" FOR EACH ROW EXECUTE FUNCTION "update_bill_paid_amount"();
-- Create "update_timestamp" function
CREATE FUNCTION "update_timestamp" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;
-- Create trigger "branches_set_updated_at"
CREATE TRIGGER "branches_set_updated_at" BEFORE UPDATE ON "branches" FOR EACH ROW EXECUTE FUNCTION "update_timestamp"();
-- Create "update_estimate_totals" function
CREATE FUNCTION "update_estimate_totals" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE estimates
  SET 
    subtotal = COALESCE((
      SELECT SUM(quantity * unit_price * (1 - discount_percent / 100))
      FROM estimate_items
      WHERE estimate_id = COALESCE(NEW.estimate_id, OLD.estimate_id)
    ), 0),
    tax_amount = COALESCE((
      SELECT SUM(tax_amount)
      FROM estimate_items
      WHERE estimate_id = COALESCE(NEW.estimate_id, OLD.estimate_id)
    ), 0),
    total_amount = COALESCE((
      SELECT SUM(line_total)
      FROM estimate_items
      WHERE estimate_id = COALESCE(NEW.estimate_id, OLD.estimate_id)
    ), 0),
    updated_at = NOW()
  WHERE id = COALESCE(NEW.estimate_id, OLD.estimate_id);
  
  RETURN COALESCE(NEW, OLD);
END;
$$;
-- Create trigger "trigger_update_estimate_totals"
CREATE TRIGGER "trigger_update_estimate_totals" AFTER DELETE OR INSERT OR UPDATE ON "estimate_items" FOR EACH ROW EXECUTE FUNCTION "update_estimate_totals"();
-- Create "update_inventory_items_updated_at" function
CREATE FUNCTION "update_inventory_items_updated_at" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;
-- Create trigger "update_inventory_items_updated_at"
CREATE TRIGGER "update_inventory_items_updated_at" BEFORE UPDATE ON "inventory_items" FOR EACH ROW EXECUTE FUNCTION "update_inventory_items_updated_at"();
-- Create "set_updated_at" function
CREATE FUNCTION "set_updated_at" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;
-- Create trigger "inventory_locations_set_updated_at"
CREATE TRIGGER "inventory_locations_set_updated_at" BEFORE UPDATE ON "inventory_locations" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();
-- Create trigger "inventory_suppliers_set_updated_at"
CREATE TRIGGER "inventory_suppliers_set_updated_at" BEFORE UPDATE ON "inventory_suppliers" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();
-- Create "calculate_weighted_average_cost" function
CREATE FUNCTION "calculate_weighted_average_cost" ("p_item_id" uuid) RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_total_cost NUMERIC := 0;
  v_total_quantity INTEGER := 0;
  v_avg_cost NUMERIC := 0;
BEGIN
  -- Calculate from cost layers (remaining inventory)
  SELECT 
    COALESCE(SUM(remaining_quantity * unit_cost), 0),
    COALESCE(SUM(remaining_quantity), 0)
  INTO v_total_cost, v_total_quantity
  FROM inventory_cost_layers
  WHERE item_id = p_item_id AND remaining_quantity > 0;
  
  IF v_total_quantity > 0 THEN
    v_avg_cost := v_total_cost / v_total_quantity;
  END IF;
  
  RETURN v_avg_cost;
END;
$$;
-- Set comment to function: "calculate_weighted_average_cost"
COMMENT ON FUNCTION "calculate_weighted_average_cost" IS 'Calculates weighted average cost for an item';
-- Create "update_cost_layers_on_purchase" function
CREATE FUNCTION "update_cost_layers_on_purchase" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  -- Only process 'in' transactions with unit_price
  IF NEW.transaction_type = 'in' AND NEW.unit_price IS NOT NULL AND NEW.unit_price > 0 THEN
    INSERT INTO inventory_cost_layers (
      item_id,
      purchase_transaction_id,
      quantity,
      unit_cost,
      remaining_quantity,
      purchase_date
    ) VALUES (
      NEW.item_id,
      NEW.id,
      NEW.quantity,
      NEW.unit_price,
      NEW.quantity,
      NEW.created_at
    );
    
    -- Update weighted average cost
    UPDATE inventory_items
    SET average_cost = calculate_weighted_average_cost(NEW.item_id),
        total_cost_value = calculate_weighted_average_cost(NEW.item_id) * current_stock,
        updated_at = NOW()
    WHERE id = NEW.item_id;
  END IF;
  
  RETURN NEW;
END;
$$;
-- Create trigger "trigger_update_cost_layers_on_purchase"
CREATE TRIGGER "trigger_update_cost_layers_on_purchase" AFTER INSERT ON "inventory_transactions" FOR EACH ROW EXECUTE FUNCTION "update_cost_layers_on_purchase"();
-- Create "adjust_stock_level" function
CREATE FUNCTION "adjust_stock_level" ("p_item" uuid, "p_location" uuid, "p_delta" numeric) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_item IS NULL OR p_location IS NULL OR p_delta = 0 THEN
    RETURN;
  END IF;

  INSERT INTO inventory_stock_levels (item_id, location_id, quantity, updated_at)
  VALUES (p_item, p_location, p_delta, timezone('utc', now()))
  ON CONFLICT (item_id, location_id)
  DO UPDATE SET
    quantity = inventory_stock_levels.quantity + EXCLUDED.quantity,
    updated_at = timezone('utc', now());

  UPDATE inventory_items
    SET current_stock = COALESCE((
      SELECT SUM(quantity)
      FROM inventory_stock_levels
      WHERE item_id = p_item
    ), 0),
    updated_at = timezone('utc', now())
  WHERE id = p_item;
END;
$$;
-- Create "apply_inventory_transaction" function
CREATE FUNCTION "apply_inventory_transaction" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.transaction_type = 'in' THEN
    PERFORM adjust_stock_level(NEW.item_id, COALESCE(NEW.location_id, NEW.target_location_id), NEW.quantity);
  ELSIF NEW.transaction_type = 'out' THEN
    PERFORM adjust_stock_level(NEW.item_id, COALESCE(NEW.location_id, NEW.target_location_id), NEW.quantity * -1);
  ELSIF NEW.transaction_type = 'transfer' THEN
    PERFORM adjust_stock_level(NEW.item_id, NEW.location_id, NEW.quantity * -1);
    PERFORM adjust_stock_level(NEW.item_id, NEW.target_location_id, NEW.quantity);
  ELSIF NEW.transaction_type = 'adjustment' THEN
    PERFORM adjust_stock_level(NEW.item_id, COALESCE(NEW.location_id, NEW.target_location_id), NEW.quantity);
  END IF;

  RETURN NEW;
END;
$$;
-- Create trigger "trigger_update_inventory_stock"
CREATE TRIGGER "trigger_update_inventory_stock" AFTER INSERT ON "inventory_transactions" FOR EACH ROW EXECUTE FUNCTION "apply_inventory_transaction"();
-- Create "update_invoice_totals" function
CREATE FUNCTION "update_invoice_totals" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE invoices
  SET 
    subtotal = COALESCE((
      SELECT SUM(quantity * unit_price * (1 - discount_percent / 100))
      FROM invoice_items
      WHERE invoice_id = COALESCE(NEW.invoice_id, OLD.invoice_id)
    ), 0),
    tax_amount = COALESCE((
      SELECT SUM(tax_amount)
      FROM invoice_items
      WHERE invoice_id = COALESCE(NEW.invoice_id, OLD.invoice_id)
    ), 0),
    total_amount = COALESCE((
      SELECT SUM(line_total)
      FROM invoice_items
      WHERE invoice_id = COALESCE(NEW.invoice_id, OLD.invoice_id)
    ), 0),
    updated_at = NOW()
  WHERE id = COALESCE(NEW.invoice_id, OLD.invoice_id);
  
  RETURN COALESCE(NEW, OLD);
END;
$$;
-- Create trigger "trigger_update_invoice_totals"
CREATE TRIGGER "trigger_update_invoice_totals" AFTER DELETE OR INSERT OR UPDATE ON "invoice_items" FOR EACH ROW EXECUTE FUNCTION "update_invoice_totals"();
-- Create "update_invoice_paid_amount" function
CREATE FUNCTION "update_invoice_paid_amount" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE invoices
  SET 
    paid_amount = COALESCE((
      SELECT SUM(payment_amount)
      FROM invoice_payments
      WHERE invoice_id = COALESCE(NEW.invoice_id, OLD.invoice_id)
    ), 0),
    status = CASE
      WHEN COALESCE((
        SELECT SUM(payment_amount)
        FROM invoice_payments
        WHERE invoice_id = COALESCE(NEW.invoice_id, OLD.invoice_id)
      ), 0) >= total_amount THEN 'paid'
      WHEN COALESCE((
        SELECT SUM(payment_amount)
        FROM invoice_payments
        WHERE invoice_id = COALESCE(NEW.invoice_id, OLD.invoice_id)
      ), 0) > 0 THEN 'partial'
      WHEN due_date < CURRENT_DATE AND status != 'paid' THEN 'overdue'
      ELSE status
    END,
    updated_at = NOW()
  WHERE id = COALESCE(NEW.invoice_id, OLD.invoice_id);
  
  RETURN COALESCE(NEW, OLD);
END;
$$;
-- Create trigger "trigger_update_invoice_paid_amount"
CREATE TRIGGER "trigger_update_invoice_paid_amount" AFTER DELETE OR INSERT OR UPDATE ON "invoice_payments" FOR EACH ROW EXECUTE FUNCTION "update_invoice_paid_amount"();
-- Create trigger "organizations_set_updated_at"
CREATE TRIGGER "organizations_set_updated_at" BEFORE UPDATE ON "organizations" FOR EACH ROW EXECUTE FUNCTION "update_timestamp"();
-- Create trigger "purchase_orders_set_updated_at"
CREATE TRIGGER "purchase_orders_set_updated_at" BEFORE UPDATE ON "purchase_orders" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();
-- Create trigger "user_branch_map_set_updated_at"
CREATE TRIGGER "user_branch_map_set_updated_at" BEFORE UPDATE ON "user_branch_map" FOR EACH ROW EXECUTE FUNCTION "update_timestamp"();
-- Create trigger "update_user_roles_updated_at"
CREATE TRIGGER "update_user_roles_updated_at" BEFORE UPDATE ON "user_roles" FOR EACH ROW EXECUTE FUNCTION "update_updated_at_column"();
-- Create "admin_get_all_users" function
CREATE FUNCTION "admin_get_all_users" () RETURNS TABLE ("user_id" uuid, "email" text, "full_name" text, "last_sign_in" timestamptz, "created_at" timestamptz) LANGUAGE sql SECURITY DEFINER SET "search_path" = public AS $$
SELECT
    u.id AS user_id,
    u.email,
    COALESCE(u.raw_user_meta_data->>'full_name', '') AS full_name,
    u.last_sign_in_at AS last_sign_in,
    u.created_at
  FROM auth.users u
  WHERE EXISTS (
    SELECT 1
    FROM user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role = 'admin'
  )
  ORDER BY u.created_at DESC;
$$;
-- Set comment to function: "admin_get_all_users"
COMMENT ON FUNCTION "admin_get_all_users" IS 'Returns basic directory information (id, email, full_name, last_sign_in) for all Supabase auth users. Restricted to application admins.';
-- Create "allocate_cost_layers_on_sale" function
CREATE FUNCTION "allocate_cost_layers_on_sale" ("p_item_id" uuid, "p_quantity" integer, "p_cost_method" text) RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_cogs NUMERIC := 0;
  v_remaining_qty INTEGER := p_quantity;
  v_layer RECORD;
  v_order_by TEXT;
BEGIN
  -- Determine sort order based on cost method
  IF p_cost_method = 'fifo' THEN
    v_order_by := 'ASC';
  ELSIF p_cost_method = 'lifo' THEN
    v_order_by := 'DESC';
  ELSE
    -- Weighted average - use current average cost
    SELECT average_cost INTO v_cogs
    FROM inventory_items
    WHERE id = p_item_id;
    
    RETURN COALESCE(v_cogs * p_quantity, 0);
  END IF;
  
  -- Allocate from cost layers
  FOR v_layer IN
    EXECUTE format('
      SELECT * FROM inventory_cost_layers
      WHERE item_id = $1 AND remaining_quantity > 0
      ORDER BY purchase_date %s
      FOR UPDATE
    ', v_order_by)
    USING p_item_id
  LOOP
    IF v_remaining_qty <= 0 THEN
      EXIT;
    END IF;
    
    IF v_layer.remaining_quantity >= v_remaining_qty THEN
      -- Use entire remaining quantity from this layer
      v_cogs := v_cogs + (v_remaining_qty * v_layer.unit_cost);
      
      -- Update layer
      UPDATE inventory_cost_layers
      SET remaining_quantity = remaining_quantity - v_remaining_qty
      WHERE id = v_layer.id;
      
      v_remaining_qty := 0;
    ELSE
      -- Use all from this layer and continue
      v_cogs := v_cogs + (v_layer.remaining_quantity * v_layer.unit_cost);
      
      -- Update layer
      UPDATE inventory_cost_layers
      SET remaining_quantity = 0
      WHERE id = v_layer.id;
      
      v_remaining_qty := v_remaining_qty - v_layer.remaining_quantity;
    END IF;
  END LOOP;
  
  -- Update weighted average cost after sale
  UPDATE inventory_items
  SET average_cost = calculate_weighted_average_cost(p_item_id),
      total_cost_value = calculate_weighted_average_cost(p_item_id) * current_stock,
      updated_at = NOW()
  WHERE id = p_item_id;
  
  RETURN v_cogs;
END;
$$;
-- Create "cell_grouping_device_approval_on" function
CREATE FUNCTION "cell_grouping_device_approval_on" () RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT EXISTS (SELECT 1 FROM cell_grouping_devices WHERE status = 'active'); $$;
-- Create "cell_grouping_key_hash" function
CREATE FUNCTION "cell_grouping_key_hash" ("p_key" text) RETURNS text LANGUAGE plpgsql IMMUTABLE SET "search_path" = public AS $$
BEGIN
  IF p_key IS NULL OR p_key !~ '^[0-9a-f]{64}$' THEN
    RETURN NULL;
  END IF;
  RETURN encode(extensions.digest(p_key, 'sha256'), 'hex');
END;
$$;
-- Create "request_client_ip" function
CREATE FUNCTION "request_client_ip" () RETURNS inet LANGUAGE plpgsql STABLE SET "search_path" = public AS $$
DECLARE
  headers JSON := NULLIF(current_setting('request.headers', true), '')::json;
  raw TEXT := trim(COALESCE(headers ->> 'cf-connecting-ip', ''));
BEGIN
  IF raw = '' THEN
    RETURN NULL;
  END IF;
  RETURN raw::inet;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$$;
-- Create "cell_grouping_request_from_office" function
CREATE FUNCTION "cell_grouping_request_from_office" () RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  configured BOOLEAN;
  ip INET;
BEGIN
  SELECT EXISTS (SELECT 1 FROM cell_grouping_office_ips) INTO configured;
  IF NOT configured THEN
    RETURN TRUE;                       -- restriction not switched on yet
  END IF;
  ip := request_client_ip();
  IF ip IS NULL THEN
    RETURN FALSE;                      -- unknown origin: treat as outside the office
  END IF;
  RETURN EXISTS (SELECT 1 FROM cell_grouping_office_ips WHERE ip <<= ip_range);
END;
$$;
-- Create "cell_grouping_access_problem" function
CREATE FUNCTION "cell_grouping_access_problem" ("p_device_key" text) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN 'NOT_SIGNED_IN';
  END IF;
  IF is_current_user_admin() THEN
    RETURN NULL;
  END IF;
  IF NOT (current_user_has_any_permission('process_grading_reports', 'cell_grouping')
          OR current_user_has_any_permission('manage_grouping_rules', 'cell_grouping')) THEN
    RETURN 'NO_PERMISSION';
  END IF;
  IF NOT cell_grouping_request_from_office() THEN
    RETURN 'OFFICE_ONLY';
  END IF;
  IF cell_grouping_device_approval_on() AND NOT EXISTS (
    SELECT 1 FROM cell_grouping_devices WHERE key_hash = cell_grouping_key_hash(p_device_key) AND status = 'active'
  ) THEN
    RETURN 'DEVICE_NOT_APPROVED';
  END IF;
  RETURN NULL;
END;
$$;
-- Create "cell_grouping_decide_device" function
CREATE FUNCTION "cell_grouping_decide_device" ("p_id" uuid, "p_action" text, "p_name" text DEFAULT NULL::text, "p_asset_tag" text DEFAULT NULL::text, "p_mac_address" text DEFAULT NULL::text) RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  d cell_grouping_devices;
  me_email TEXT := (SELECT email FROM auth.users WHERE id = auth.uid());
BEGIN
  IF NOT is_current_user_admin() THEN RAISE EXCEPTION 'Only administrators can approve or revoke devices.'; END IF;
  SELECT * INTO d FROM cell_grouping_devices WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Device not found.'; END IF;

  IF p_action = 'approve' AND d.status = 'pending' THEN
    UPDATE cell_grouping_devices SET
      status = 'active',
      name = COALESCE(NULLIF(left(trim(p_name), 120), ''), name),
      asset_tag = NULLIF(left(trim(COALESCE(p_asset_tag, '')), 60), ''),
      mac_address = NULLIF(upper(left(trim(COALESCE(p_mac_address, '')), 40)), ''),
      decided_by = auth.uid(), decided_by_email = me_email, decided_at = TIMEZONE('utc'::text, NOW())
    WHERE id = p_id;
  ELSIF p_action = 'reject' AND d.status = 'pending' THEN
    UPDATE cell_grouping_devices SET status = 'rejected', decided_by = auth.uid(), decided_by_email = me_email, decided_at = TIMEZONE('utc'::text, NOW())
    WHERE id = p_id;
  ELSIF p_action = 'revoke' AND d.status = 'active' THEN
    UPDATE cell_grouping_devices SET status = 'revoked', revoked_by = auth.uid(), revoked_by_email = me_email, revoked_at = TIMEZONE('utc'::text, NOW())
    WHERE id = p_id;
  ELSE
    RAISE EXCEPTION 'Cannot % a device that is %.', p_action, d.status;
  END IF;
  RETURN json_build_object('id', p_id, 'action', p_action);
END;
$$;
-- Create "cell_grouping_device_status" function
CREATE FUNCTION "cell_grouping_device_status" ("p_device_key" text) RETURNS json LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT json_build_object(
    'approval_on', cell_grouping_device_approval_on(),
    'status', COALESCE(d.status, 'unknown'),
    'name', d.name,
    'problem', cell_grouping_access_problem(p_device_key)
  )
  FROM (SELECT 1) AS one
  LEFT JOIN cell_grouping_devices d ON d.key_hash = cell_grouping_key_hash(p_device_key);
$$;
-- Create "cell_grouping_latest_rules_id" function
CREATE FUNCTION "cell_grouping_latest_rules_id" ("p_chemistry" text) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT id FROM cell_grouping_rules WHERE chemistry = p_chemistry ORDER BY uploaded_at DESC LIMIT 1; $$;
-- Create "cell_grouping_office_status" function
CREATE FUNCTION "cell_grouping_office_status" () RETURNS json LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT json_build_object(
    'configured', EXISTS (SELECT 1 FROM cell_grouping_office_ips),
    'from_office', cell_grouping_request_from_office(),
    'is_admin', is_current_user_admin(),
    'client_ip', host(request_client_ip()),
    'ip_headers', CASE WHEN is_current_user_admin() THEN (
      SELECT json_object_agg(key, value)
      FROM json_each_text(NULLIF(current_setting('request.headers', true), '')::json)
      WHERE key IN ('cf-connecting-ip', 'x-forwarded-for', 'x-real-ip', 'true-client-ip', 'x-client-ip')
    ) END
  );
$$;
-- Create "cell_grouping_published_rules" function
CREATE FUNCTION "cell_grouping_published_rules" ("p_device_key" text) RETURNS TABLE ("id" uuid, "chemistry" text, "file_name" text, "yaml_text" text, "uploaded_by_email" text, "uploaded_at" timestamptz) LANGUAGE plpgsql STABLE SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  problem TEXT := cell_grouping_access_problem(p_device_key);
BEGIN
  IF problem IS NOT NULL THEN
    RAISE EXCEPTION '%', problem USING HINT = 'cell_grouping_access';
  END IF;
  RETURN QUERY
    SELECT DISTINCT ON (r.chemistry) r.id, r.chemistry, r.file_name, r.yaml_text, r.uploaded_by_email, r.uploaded_at
    FROM cell_grouping_rules r
    ORDER BY r.chemistry, r.uploaded_at DESC;
END;
$$;
-- Create "cell_grouping_run_needs_rerun" function
CREATE FUNCTION "cell_grouping_run_needs_rerun" ("r" "cell_grouping_runs") RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT r.unassigned_count > 0
     AND r.report_path IS NOT NULL
     AND cell_grouping_latest_rules_id(r.chemistry) IS NOT NULL
     AND r.rules_id IS DISTINCT FROM cell_grouping_latest_rules_id(r.chemistry)
     AND NOT EXISTS (SELECT 1 FROM cell_grouping_runs c WHERE c.rerun_of = r.id);
$$;
-- Create "cell_grouping_record_run" function
CREATE FUNCTION "cell_grouping_record_run" ("p_device_key" text, "p_run" jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  problem TEXT := cell_grouping_access_problem(p_device_key);
  run_id UUID := (p_run ->> 'id')::uuid;
  original_id UUID := NULLIF(p_run ->> 'rerun_of', '')::uuid;
  original cell_grouping_runs;
  v_input_path TEXT := p_run ->> 'input_path';
  v_raw_path TEXT := NULLIF(p_run ->> 'raw_input_path', '');
BEGIN
  IF problem IS NOT NULL THEN
    RAISE EXCEPTION '%', problem USING HINT = 'cell_grouping_access';
  END IF;
  IF original_id IS NOT NULL THEN
    SELECT * INTO original FROM cell_grouping_runs WHERE id = original_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The run to rerun was not found.';
    END IF;
    IF NOT cell_grouping_run_needs_rerun(original) THEN
      RAISE EXCEPTION 'This run was already rerun, has no NA cells, or already uses the newest rules.';
    END IF;
    IF original.chemistry IS DISTINCT FROM p_run ->> 'chemistry'
       OR NULLIF(p_run ->> 'rules_id', '')::uuid IS DISTINCT FROM cell_grouping_latest_rules_id(original.chemistry) THEN
      RAISE EXCEPTION 'A rerun must use the newest published % rules. Reload the page and try again.', original.chemistry;
    END IF;
    -- a rerun keeps the original's input; only its report is new
    v_input_path := original.input_path;
    v_raw_path := original.raw_input_path;
  END IF;
  INSERT INTO cell_grouping_runs (
    id, user_id, user_email, chemistry, rules_id, rules_file_name, input_kind, input_file_name, input_file_count,
    input_file_names, cells_read, cells_removed, cells_not_converted, cells_grouped, group_counts,
    unassigned_count, rejected_count, input_path, report_path, raw_input_path, rerun_of
  ) VALUES (
    run_id, auth.uid(), (SELECT email FROM auth.users WHERE id = auth.uid()),
    p_run ->> 'chemistry', NULLIF(p_run ->> 'rules_id', '')::uuid, p_run ->> 'rules_file_name', p_run ->> 'input_kind',
    p_run ->> 'input_file_name', COALESCE((p_run ->> 'input_file_count')::int, 1),
    CASE WHEN jsonb_typeof(p_run -> 'input_file_names') = 'array'
         THEN ARRAY(SELECT jsonb_array_elements_text(p_run -> 'input_file_names')) END,
    (p_run ->> 'cells_read')::int, COALESCE((p_run ->> 'cells_removed')::int, 0), COALESCE((p_run ->> 'cells_not_converted')::int, 0),
    (p_run ->> 'cells_grouped')::int, COALESCE(p_run -> 'group_counts', '{}'::jsonb),
    COALESCE((p_run ->> 'unassigned_count')::int, 0), COALESCE((p_run ->> 'rejected_count')::int, 0),
    v_input_path, p_run ->> 'report_path', v_raw_path, original_id
  );
  RETURN run_id;
END;
$$;
-- Create "cell_grouping_request_device" function
CREATE FUNCTION "cell_grouping_request_device" ("p_device_key" text, "p_name" text, "p_user_agent" text DEFAULT NULL::text) RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  h TEXT := cell_grouping_key_hash(p_device_key);
  existing cell_grouping_devices;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first.'; END IF;
  IF NOT (is_current_user_admin()
          OR current_user_has_any_permission('process_grading_reports', 'cell_grouping')
          OR current_user_has_any_permission('manage_grouping_rules', 'cell_grouping')) THEN
    RAISE EXCEPTION 'You do not have access to Group cells.';
  END IF;
  IF h IS NULL THEN RAISE EXCEPTION 'Invalid device key.'; END IF;
  IF length(trim(COALESCE(p_name, ''))) = 0 THEN RAISE EXCEPTION 'Give the device a name.'; END IF;

  SELECT * INTO existing FROM cell_grouping_devices WHERE key_hash = h;
  IF FOUND THEN
    -- a revoked/rejected key is never reused: the app makes a new key and asks again
    RETURN json_build_object('status', existing.status);
  END IF;

  INSERT INTO cell_grouping_devices (key_hash, name, user_agent, requested_by, requested_by_email)
  VALUES (h, left(trim(p_name), 120), left(p_user_agent, 300), auth.uid(), (SELECT email FROM auth.users WHERE id = auth.uid()));
  RETURN json_build_object('status', 'pending');
END;
$$;
-- Create "cell_grouping_rerun_candidates" function
CREATE FUNCTION "cell_grouping_rerun_candidates" ("p_device_key" text) RETURNS SETOF json LANGUAGE plpgsql STABLE SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  problem TEXT := cell_grouping_access_problem(p_device_key);
BEGIN
  IF problem IS NOT NULL THEN
    RAISE EXCEPTION '%', problem USING HINT = 'cell_grouping_access';
  END IF;
  RETURN QUERY
    SELECT json_build_object(
      'id', r.id, 'created_at', r.created_at, 'user_email', r.user_email, 'chemistry', r.chemistry,
      'rules_id', r.rules_id, 'rules_file_name', r.rules_file_name, 'input_kind', r.input_kind,
      'input_file_name', r.input_file_name, 'input_file_count', r.input_file_count,
      'input_file_names', r.input_file_names, 'cells_read', r.cells_read, 'cells_removed', r.cells_removed,
      'cells_not_converted', r.cells_not_converted, 'cells_grouped', r.cells_grouped,
      'group_counts', r.group_counts, 'unassigned_count', r.unassigned_count, 'rejected_count', r.rejected_count,
      'report_path', r.report_path, 'rerun_of', r.rerun_of
    )
    FROM cell_grouping_runs r
    WHERE cell_grouping_run_needs_rerun(r)
    ORDER BY r.created_at DESC
    LIMIT 500;
END;
$$;
-- Create "cell_grouping_rerun_read_allowed" function
CREATE FUNCTION "cell_grouping_rerun_read_allowed" ("p_object_name" text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT (is_current_user_admin() OR current_user_has_any_permission('process_grading_reports', 'cell_grouping'))
     AND EXISTS (
       SELECT 1 FROM cell_grouping_runs r
       WHERE r.id::text = split_part(p_object_name, '/', 3)     -- path: yyyy/mm/<run id>/<kind>/<file>
         AND r.report_path = p_object_name
         AND cell_grouping_run_needs_rerun(r)
     );
$$;
-- Create "cell_grouping_run_upload_allowed" function
CREATE FUNCTION "cell_grouping_run_upload_allowed" ("p_object_name" text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT EXISTS (
    SELECT 1 FROM cell_grouping_runs r
    WHERE r.id::text = split_part(p_object_name, '/', 3)       -- path: yyyy/mm/<run id>/<kind>/<file>
      AND r.user_id = auth.uid()
      AND r.created_at > TIMEZONE('utc'::text, NOW()) - INTERVAL '1 hour'
      AND p_object_name IN (r.input_path, r.report_path, r.raw_input_path)
  );
$$;
-- Create "ensure_inventory_manager" function
CREATE FUNCTION "ensure_inventory_manager" () RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM user_roles
    WHERE user_id = auth.uid()
      AND role IN ('admin', 'creator')
  ) THEN
    RAISE EXCEPTION 'Insufficient privileges to manage inventory';
  END IF;
END;
$$;
-- Create "create_purchase_order" function
CREATE FUNCTION "create_purchase_order" ("po_data" jsonb, "po_items" jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  new_po_id UUID;
BEGIN
  PERFORM ensure_inventory_manager();

  INSERT INTO purchase_orders (
    branch_id,
    supplier_id,
    location_id,
    order_number,
    status,
    expected_date,
    reference_number,
    notes,
    total_amount,
    created_by
  )
  SELECT
    (po_data->>'branch_id')::UUID,
    (po_data->>'supplier_id')::UUID,
    (po_data->>'location_id')::UUID,
    COALESCE(po_data->>'order_number', 'PO-' || TO_CHAR(NOW(), 'YYYYMMDDHH24MISS') || '-' || substr(md5(random()::text), 1, 4)),
    COALESCE(po_data->>'status', 'draft'),
    (po_data->>'expected_date')::DATE,
    po_data->>'reference_number',
    po_data->>'notes',
    COALESCE((po_data->>'total_amount')::NUMERIC, 0),
    auth.uid()
  RETURNING id INTO new_po_id;

  INSERT INTO purchase_order_items (purchase_order_id, item_id, quantity, unit_price, notes)
  SELECT
    new_po_id,
    (item->>'item_id')::UUID,
    COALESCE((item->>'quantity')::NUMERIC, 0),
    (item->>'unit_price')::NUMERIC,
    item->>'notes'
  FROM jsonb_array_elements(po_items) AS item;

  UPDATE purchase_orders
    SET total_amount = COALESCE((
      SELECT SUM(COALESCE(quantity, 0) * COALESCE(unit_price, 0))
      FROM purchase_order_items
      WHERE purchase_order_id = new_po_id
    ), 0)
  WHERE id = new_po_id;

  RETURN new_po_id;
END;
$$;
-- Create "generate_bill_number" function
CREATE FUNCTION "generate_bill_number" () RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  today DATE := CURRENT_DATE;
  date_prefix TEXT;
  sequence_num INTEGER;
BEGIN
  date_prefix := TO_CHAR(today, 'YYYYMMDD');
  
  SELECT COALESCE(MAX(CAST(SUBSTRING(bill_number FROM LENGTH(date_prefix) + 2) AS INTEGER)), 0) + 1
  INTO sequence_num
  FROM bills
  WHERE bill_number LIKE date_prefix || '-%';
  
  RETURN 'BILL-' || date_prefix || '-' || LPAD(sequence_num::TEXT, 4, '0');
END;
$$;
-- Create "generate_estimate_number" function
CREATE FUNCTION "generate_estimate_number" () RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  today DATE := CURRENT_DATE;
  date_prefix TEXT;
  sequence_num INTEGER;
BEGIN
  date_prefix := TO_CHAR(today, 'YYYYMMDD');
  
  -- Get next sequence number for today
  SELECT COALESCE(MAX(CAST(SUBSTRING(estimate_number FROM LENGTH(date_prefix) + 2) AS INTEGER)), 0) + 1
  INTO sequence_num
  FROM estimates
  WHERE estimate_number LIKE date_prefix || '-%';
  
  RETURN 'EST-' || date_prefix || '-' || LPAD(sequence_num::TEXT, 4, '0');
END;
$$;
-- Create "generate_inventory_serial_number" function
CREATE FUNCTION "generate_inventory_serial_number" () RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  today_prefix TEXT;
  sequence_num INTEGER;
  new_serial TEXT;
BEGIN
  -- Get today's date prefix (YYYYMMDD)
  today_prefix := TO_CHAR(NOW(), 'YYYYMMDD');
  
  -- Get the highest sequence number for today
  SELECT COALESCE(MAX(
    CAST(SUBSTRING(serial_number FROM LENGTH('INV-') + 9 FOR 4) AS INTEGER)
  ), 0) + 1
  INTO sequence_num
  FROM inventory_items
  WHERE serial_number LIKE 'INV-' || today_prefix || '-%';
  
  -- Generate new serial number
  new_serial := 'INV-' || today_prefix || '-' || LPAD(sequence_num::TEXT, 4, '0');
  
  RETURN new_serial;
END;
$$;
-- Create "generate_invoice_number" function
CREATE FUNCTION "generate_invoice_number" () RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  today DATE := CURRENT_DATE;
  date_prefix TEXT;
  sequence_num INTEGER;
BEGIN
  date_prefix := TO_CHAR(today, 'YYYYMMDD');
  
  -- Get next sequence number for today
  SELECT COALESCE(MAX(CAST(SUBSTRING(invoice_number FROM LENGTH(date_prefix) + 2) AS INTEGER)), 0) + 1
  INTO sequence_num
  FROM invoices
  WHERE invoice_number LIKE date_prefix || '-%';
  
  RETURN date_prefix || '-' || LPAD(sequence_num::TEXT, 4, '0');
END;
$$;
-- Create "generate_po_number" function
CREATE FUNCTION "generate_po_number" () RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  today DATE := CURRENT_DATE;
  date_prefix TEXT;
  sequence_num INTEGER;
BEGIN
  date_prefix := TO_CHAR(today, 'YYYYMMDD');
  
  SELECT COALESCE(MAX(CAST(SUBSTRING(po_number FROM LENGTH(date_prefix) + 2) AS INTEGER)), 0) + 1
  INTO sequence_num
  FROM purchase_orders
  WHERE po_number LIKE date_prefix || '-%';
  
  RETURN 'PO-' || date_prefix || '-' || LPAD(sequence_num::TEXT, 4, '0');
END;
$$;
-- Create "get_accounts_payable_summary" function
CREATE FUNCTION "get_accounts_payable_summary" () RETURNS TABLE ("vendor_id" uuid, "vendor_name" text, "total_billed" numeric, "total_paid" numeric, "outstanding_amount" numeric, "overdue_amount" numeric, "bill_count" bigint) LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  RETURN QUERY
  SELECT 
    c.id,
    COALESCE(c.company_name, c.contact_name) as vendor_name,
    COALESCE(SUM(b.total_amount), 0) as total_billed,
    COALESCE(SUM(b.paid_amount), 0) as total_paid,
    COALESCE(SUM(b.balance_amount), 0) as outstanding_amount,
    COALESCE(SUM(CASE WHEN b.due_date < CURRENT_DATE AND b.status != 'paid' THEN b.balance_amount ELSE 0 END), 0) as overdue_amount,
    COUNT(b.id) as bill_count
  FROM contacts c
  LEFT JOIN bills b ON c.id = b.vendor_id AND b.status != 'cancelled'
  WHERE c.contact_type = 'vendor' AND c.status = 'active'
  GROUP BY c.id, c.company_name, c.contact_name
  HAVING COALESCE(SUM(b.balance_amount), 0) > 0
  ORDER BY outstanding_amount DESC;
END;
$$;
-- Create "get_accounts_receivable_summary" function
CREATE FUNCTION "get_accounts_receivable_summary" () RETURNS TABLE ("customer_id" uuid, "customer_name" text, "total_invoiced" numeric, "total_paid" numeric, "outstanding_amount" numeric, "overdue_amount" numeric, "invoice_count" bigint) LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  RETURN QUERY
  SELECT 
    c.id,
    COALESCE(c.company_name, c.contact_name) as customer_name,
    COALESCE(SUM(i.total_amount), 0) as total_invoiced,
    COALESCE(SUM(i.paid_amount), 0) as total_paid,
    COALESCE(SUM(i.balance_amount), 0) as outstanding_amount,
    COALESCE(SUM(CASE WHEN i.due_date < CURRENT_DATE AND i.status != 'paid' THEN i.balance_amount ELSE 0 END), 0) as overdue_amount,
    COUNT(i.id) as invoice_count
  FROM contacts c
  LEFT JOIN invoices i ON c.id = i.customer_id AND i.status != 'cancelled'
  WHERE c.contact_type = 'customer' AND c.status = 'active'
  GROUP BY c.id, c.company_name, c.contact_name
  HAVING COALESCE(SUM(i.balance_amount), 0) > 0
  ORDER BY outstanding_amount DESC;
END;
$$;
-- Create "get_branch_stock" function
CREATE FUNCTION "get_branch_stock" ("p_branch" uuid) RETURNS TABLE ("item_id" uuid, "location_id" uuid, "location_name" text, "branch_id" uuid, "quantity" numeric) LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  RETURN QUERY
  SELECT
    isl.item_id,
    isl.location_id,
    il.name,
    il.branch_id,
    isl.quantity
  FROM inventory_stock_levels isl
  JOIN inventory_locations il ON il.id = isl.location_id
  WHERE il.branch_id = p_branch;
END;
$$;
-- Create "get_cell_data_from_jsonb" function
CREATE FUNCTION "get_cell_data_from_jsonb" ("job_cell_data" jsonb) RETURNS TABLE ("series_index" integer, "parallel_index" integer, "capacity_mah" numeric, "voltage" numeric) LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  grid_data JSONB;
  row_data JSONB;
  cell_data JSONB;
  s_idx INTEGER := 0;
  p_idx INTEGER;
BEGIN
  IF job_cell_data IS NULL OR job_cell_data->'grid' IS NULL THEN
    RETURN;
  END IF;

  grid_data := job_cell_data->'grid';
  
  FOR row_data IN SELECT * FROM jsonb_array_elements(grid_data)
  LOOP
    p_idx := 0;
    FOR cell_data IN SELECT * FROM jsonb_array_elements(row_data->'cells')
    LOOP
      RETURN QUERY SELECT
        s_idx,
        p_idx,
        (cell_data->>'ah')::NUMERIC,
        CASE 
          WHEN cell_data->>'v' IS NULL OR cell_data->>'v' = 'null' THEN NULL
          ELSE (cell_data->>'v')::NUMERIC
        END;
      p_idx := p_idx + 1;
    END LOOP;
    s_idx := s_idx + 1;
  END LOOP;
END;
$$;
-- Create "get_fifo_cogs" function
CREATE FUNCTION "get_fifo_cogs" ("p_item_id" uuid, "p_quantity" integer) RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_total_cogs NUMERIC := 0;
  v_remaining_qty INTEGER := p_quantity;
  v_layer RECORD;
BEGIN
  -- Get cost layers ordered by purchase date (FIFO = oldest first)
  FOR v_layer IN
    SELECT * FROM inventory_cost_layers
    WHERE item_id = p_item_id 
      AND remaining_quantity > 0
    ORDER BY purchase_date ASC
  LOOP
    IF v_remaining_qty <= 0 THEN
      EXIT;
    END IF;
    
    IF v_layer.remaining_quantity >= v_remaining_qty THEN
      -- Use entire remaining quantity from this layer
      v_total_cogs := v_total_cogs + (v_remaining_qty * v_layer.unit_cost);
      v_remaining_qty := 0;
    ELSE
      -- Use all from this layer and continue
      v_total_cogs := v_total_cogs + (v_layer.remaining_quantity * v_layer.unit_cost);
      v_remaining_qty := v_remaining_qty - v_layer.remaining_quantity;
    END IF;
  END LOOP;
  
  RETURN v_total_cogs;
END;
$$;
-- Set comment to function: "get_fifo_cogs"
COMMENT ON FUNCTION "get_fifo_cogs" IS 'Calculates COGS using FIFO method';
-- Create "get_lifo_cogs" function
CREATE FUNCTION "get_lifo_cogs" ("p_item_id" uuid, "p_quantity" integer) RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_total_cogs NUMERIC := 0;
  v_remaining_qty INTEGER := p_quantity;
  v_layer RECORD;
BEGIN
  -- Get cost layers ordered by purchase date DESC (LIFO = newest first)
  FOR v_layer IN
    SELECT * FROM inventory_cost_layers
    WHERE item_id = p_item_id 
      AND remaining_quantity > 0
    ORDER BY purchase_date DESC
  LOOP
    IF v_remaining_qty <= 0 THEN
      EXIT;
    END IF;
    
    IF v_layer.remaining_quantity >= v_remaining_qty THEN
      -- Use entire remaining quantity from this layer
      v_total_cogs := v_total_cogs + (v_remaining_qty * v_layer.unit_cost);
      v_remaining_qty := 0;
    ELSE
      -- Use all from this layer and continue
      v_total_cogs := v_total_cogs + (v_layer.remaining_quantity * v_layer.unit_cost);
      v_remaining_qty := v_remaining_qty - v_layer.remaining_quantity;
    END IF;
  END LOOP;
  
  RETURN v_total_cogs;
END;
$$;
-- Set comment to function: "get_lifo_cogs"
COMMENT ON FUNCTION "get_lifo_cogs" IS 'Calculates COGS using LIFO method';
-- Create "get_low_stock_items" function
CREATE FUNCTION "get_low_stock_items" () RETURNS TABLE ("id" uuid, "item_code" text, "item_name" text, "current_stock" integer, "min_stock_level" integer, "category" text) LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  RETURN QUERY
  SELECT 
    ii.id,
    ii.item_code,
    ii.item_name,
    ii.current_stock,
    ii.min_stock_level,
    ii.category
  FROM inventory_items ii
  WHERE ii.status = 'active'
    AND ii.current_stock <= ii.min_stock_level
  ORDER BY (ii.current_stock::NUMERIC / NULLIF(ii.min_stock_level, 0)) ASC;
END;
$$;
-- Set comment to function: "get_low_stock_items"
COMMENT ON FUNCTION "get_low_stock_items" IS 'Returns items that are at or below minimum stock level';
-- Create "get_periodic_pl_report" function
CREATE FUNCTION "get_periodic_pl_report" ("p_start_date" date, "p_end_date" date) RETURNS TABLE ("period_start" date, "period_end" date, "total_revenue" numeric, "total_cogs" numeric, "total_gross_profit" numeric, "gross_profit_margin" numeric, "transaction_count" bigint) LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  RETURN QUERY
  SELECT 
    p_start_date,
    p_end_date,
    COALESCE(SUM(st.total_revenue), 0) as total_revenue,
    COALESCE(SUM(st.total_cogs), 0) as total_cogs,
    COALESCE(SUM(st.gross_profit), 0) as total_gross_profit,
    CASE 
      WHEN SUM(st.total_revenue) > 0 
      THEN (SUM(st.gross_profit) / SUM(st.total_revenue)) * 100
      ELSE 0
    END as gross_profit_margin,
    COUNT(*) as transaction_count
  FROM sales_transactions st
  WHERE st.transaction_date >= p_start_date
    AND st.transaction_date <= p_end_date;
END;
$$;
-- Set comment to function: "get_periodic_pl_report"
COMMENT ON FUNCTION "get_periodic_pl_report" IS 'Returns periodic P&L report for a date range';
-- Create "get_pl_by_item" function
CREATE FUNCTION "get_pl_by_item" ("p_start_date" date, "p_end_date" date) RETURNS TABLE ("item_id" uuid, "item_code" text, "item_name" text, "total_revenue" numeric, "total_cogs" numeric, "total_gross_profit" numeric, "gross_profit_margin" numeric, "quantity_sold" integer, "avg_selling_price" numeric, "avg_cost" numeric) LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  RETURN QUERY
  SELECT 
    ii.id as item_id,
    ii.item_code,
    ii.item_name,
    COALESCE(SUM(st.total_revenue), 0) as total_revenue,
    COALESCE(SUM(st.total_cogs), 0) as total_cogs,
    COALESCE(SUM(st.gross_profit), 0) as total_gross_profit,
    CASE 
      WHEN SUM(st.total_revenue) > 0 
      THEN (SUM(st.gross_profit) / SUM(st.total_revenue)) * 100
      ELSE 0
    END as gross_profit_margin,
    COALESCE(SUM(st.quantity), 0)::INTEGER as quantity_sold,
    CASE 
      WHEN SUM(st.quantity) > 0 
      THEN SUM(st.total_revenue) / SUM(st.quantity)
      ELSE 0
    END as avg_selling_price,
    CASE 
      WHEN SUM(st.quantity) > 0 
      THEN SUM(st.total_cogs) / SUM(st.quantity)
      ELSE 0
    END as avg_cost
  FROM inventory_items ii
  LEFT JOIN sales_transactions st ON ii.id = st.item_id
    AND st.transaction_date >= p_start_date
    AND st.transaction_date <= p_end_date
  GROUP BY ii.id, ii.item_code, ii.item_name
  HAVING SUM(st.total_revenue) > 0 OR SUM(st.total_cogs) > 0
  ORDER BY total_revenue DESC;
END;
$$;
-- Set comment to function: "get_pl_by_item"
COMMENT ON FUNCTION "get_pl_by_item" IS 'Returns P&L breakdown by item for a date range';
-- Create "get_user_role" function
CREATE FUNCTION "get_user_role" ("check_user_id" uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  user_role TEXT;
BEGIN
  SELECT role INTO user_role
  FROM user_roles
  WHERE user_id = check_user_id
  ORDER BY 
    CASE role
      WHEN 'admin' THEN 1
      WHEN 'accountant' THEN 2
      WHEN 'creator' THEN 3
      WHEN 'verifier' THEN 4
      WHEN 'user' THEN 5
      ELSE 10
    END
  LIMIT 1;

  RETURN COALESCE(user_role, 'user');
END;
$$;
-- Create "record_goods_receipt" function
CREATE FUNCTION "record_goods_receipt" ("gr_data" jsonb, "gr_items" jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  new_gr_id UUID;
  po_id UUID;
BEGIN
  PERFORM ensure_inventory_manager();

  po_id := (gr_data->>'purchase_order_id')::UUID;

  INSERT INTO goods_receipts (
    purchase_order_id,
    branch_id,
    location_id,
    receipt_number,
    reference_number,
    received_date,
    notes,
    created_by
  )
  SELECT
    po_id,
    (gr_data->>'branch_id')::UUID,
    (gr_data->>'location_id')::UUID,
    COALESCE(gr_data->>'receipt_number', 'GR-' || TO_CHAR(NOW(), 'YYYYMMDDHH24MISS') || '-' || substr(md5(random()::text), 1, 4)),
    gr_data->>'reference_number',
    COALESCE((gr_data->>'received_date')::DATE, CURRENT_DATE),
    gr_data->>'notes',
    auth.uid()
  RETURNING id INTO new_gr_id;

  INSERT INTO goods_receipt_items (
    goods_receipt_id,
    purchase_order_item_id,
    item_id,
    quantity,
    unit_price,
    batch_code,
    expiry_date
  )
  SELECT
    new_gr_id,
    (item->>'purchase_order_item_id')::UUID,
    (item->>'item_id')::UUID,
    COALESCE((item->>'quantity')::NUMERIC, 0),
    (item->>'unit_price')::NUMERIC,
    item->>'batch_code',
    (item->>'expiry_date')::DATE
  FROM jsonb_array_elements(gr_items) AS item;

  -- Update purchase order line receipts
  UPDATE purchase_order_items poi
  SET received_quantity = COALESCE(received_quantity, 0) + src.quantity
  FROM (
    SELECT
      (item->>'purchase_order_item_id')::UUID AS poi_id,
      COALESCE((item->>'quantity')::NUMERIC, 0) AS quantity
    FROM jsonb_array_elements(gr_items) item
    WHERE item ? 'purchase_order_item_id'
  ) src
  WHERE poi.id = src.poi_id;

  -- Create inventory transactions for each item
  INSERT INTO inventory_transactions (
    item_id,
    transaction_type,
    quantity,
    unit_price,
    reference_number,
    reference_type,
    location_id,
    purchase_order_id,
    goods_receipt_id,
    branch_id,
    created_by
  )
  SELECT
    (item->>'item_id')::UUID,
    'in',
    COALESCE((item->>'quantity')::NUMERIC, 0),
    (item->>'unit_price')::NUMERIC,
    gr_data->>'reference_number',
    'goods_receipt',
    (gr_data->>'location_id')::UUID,
    po_id,
    new_gr_id,
    (gr_data->>'branch_id')::UUID,
    auth.uid()
  FROM jsonb_array_elements(gr_items) AS item;

  -- Update purchase order status
  IF po_id IS NOT NULL THEN
    UPDATE purchase_orders
    SET status = CASE
      WHEN NOT EXISTS (
        SELECT 1 FROM purchase_order_items
        WHERE purchase_order_id = po_id
          AND COALESCE(received_quantity, 0) < COALESCE(quantity, 0)
      ) THEN 'received'
      ELSE 'partial'
    END,
    updated_at = timezone('utc', now())
    WHERE id = po_id;
  END IF;

  RETURN new_gr_id;
END;
$$;
-- Create "request_modification" function
CREATE FUNCTION "request_modification" ("job_id" uuid, "notes" text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  current_status TEXT;
BEGIN
  -- Get job status
  SELECT status INTO current_status
  FROM battery_optimization_jobs
  WHERE id = job_id;
  
  -- Check if job exists
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Job not found';
  END IF;
  
  -- Check if user is verifier or admin
  IF NOT current_user_has_role('verifier') AND NOT is_current_user_admin() THEN
    RAISE EXCEPTION 'Only verifiers can request modifications';
  END IF;
  
  -- Check if job is pending review
  IF current_status != 'pending_review' THEN
    RAISE EXCEPTION 'Job must be in pending_review status';
  END IF;
  
  -- Update job to needs_modification
  UPDATE battery_optimization_jobs
  SET status = 'needs_modification',
      verified_by = auth.uid(),
      verification_notes = notes,
      verified_at = NOW(),
      updated_at = NOW()
  WHERE id = job_id;
  
  RETURN TRUE;
END;
$$;
-- Create "submit_job_for_review" function
CREATE FUNCTION "submit_job_for_review" ("job_id" uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  job_user_id UUID;
  current_status TEXT;
BEGIN
  -- Get job details
  SELECT user_id, status INTO job_user_id, current_status
  FROM battery_optimization_jobs
  WHERE id = job_id;
  
  -- Check if job exists
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Job not found';
  END IF;
  
  -- Check if user is the creator or admin
  IF auth.uid() != job_user_id AND NOT is_current_user_admin() THEN
    RAISE EXCEPTION 'Only the job creator can submit for review';
  END IF;
  
  -- Check if job is in valid state
  IF current_status NOT IN ('draft', 'needs_modification') THEN
    RAISE EXCEPTION 'Job must be in draft or needs_modification status';
  END IF;
  
  -- Update status
  UPDATE battery_optimization_jobs
  SET status = 'pending_review',
      updated_at = NOW()
  WHERE id = job_id;
  
  RETURN TRUE;
END;
$$;
-- Create "update_contact_balance" function
CREATE FUNCTION "update_contact_balance" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'invoices' THEN
    UPDATE contacts
    SET current_balance = COALESCE(opening_balance, 0) + COALESCE((
      SELECT SUM(balance_amount)
      FROM invoices
      WHERE customer_id = NEW.customer_id
        AND status NOT IN ('cancelled', 'paid')
    ), 0),
    updated_at = NOW()
    WHERE id = NEW.customer_id;
  ELSIF TG_TABLE_NAME = 'bills' THEN
    UPDATE contacts
    SET current_balance = COALESCE(opening_balance, 0) - COALESCE((
      SELECT SUM(balance_amount)
      FROM bills
      WHERE vendor_id = NEW.vendor_id
        AND status NOT IN ('cancelled', 'paid')
    ), 0),
    updated_at = NOW()
    WHERE id = NEW.vendor_id;
  END IF;
  
  RETURN COALESCE(NEW, OLD);
END;
$$;
-- Create "update_inventory_stock" function
CREATE FUNCTION "update_inventory_stock" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  IF NEW.transaction_type = 'in' THEN
    UPDATE inventory_items
    SET current_stock = current_stock + NEW.quantity,
        updated_at = NOW()
    WHERE id = NEW.item_id;
  ELSIF NEW.transaction_type = 'out' THEN
    UPDATE inventory_items
    SET current_stock = current_stock - NEW.quantity,
        updated_at = NOW()
    WHERE id = NEW.item_id;
  ELSIF NEW.transaction_type = 'adjustment' THEN
    -- For adjustments, quantity can be positive or negative
    UPDATE inventory_items
    SET current_stock = current_stock + NEW.quantity,
        updated_at = NOW()
    WHERE id = NEW.item_id;
  END IF;
  RETURN NEW;
END;
$$;
-- Create "user_has_permission" function
CREATE FUNCTION "user_has_permission" ("check_user_id" uuid, "check_permission" text, "check_resource" text DEFAULT NULL::text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  user_role TEXT;
BEGIN
  SELECT role INTO user_role
  FROM user_roles
  WHERE user_id = check_user_id
  ORDER BY 
    CASE role
      WHEN 'admin' THEN 1
      WHEN 'accountant' THEN 2
      WHEN 'creator' THEN 3
      WHEN 'verifier' THEN 4
      WHEN 'user' THEN 5
      ELSE 10
    END
  LIMIT 1;

  IF user_role IS NULL THEN
    user_role := 'user';
  END IF;

  RETURN EXISTS (
    SELECT 1 FROM role_permissions
    WHERE role = user_role
      AND permission = check_permission
      AND (check_resource IS NULL OR resource = check_resource)
  );
END;
$$;
-- Create "verify_job" function
CREATE FUNCTION "verify_job" ("job_id" uuid, "verification_status" text, "notes" text DEFAULT NULL::text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  current_status TEXT;
BEGIN
  -- Get job status
  SELECT status INTO current_status
  FROM battery_optimization_jobs
  WHERE id = job_id;
  
  -- Check if job exists
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Job not found';
  END IF;
  
  -- Check if user is verifier or admin
  IF NOT current_user_has_role('verifier') AND NOT is_current_user_admin() THEN
    RAISE EXCEPTION 'Only verifiers can verify jobs';
  END IF;
  
  -- Check if job is pending review
  IF current_status != 'pending_review' THEN
    RAISE EXCEPTION 'Job must be in pending_review status';
  END IF;
  
  -- Validate verification status
  IF verification_status NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Invalid verification status. Must be approved or rejected';
  END IF;
  
  -- Update job
  UPDATE battery_optimization_jobs
  SET status = verification_status,
      verified_by = auth.uid(),
      verification_notes = notes,
      verified_at = NOW(),
      updated_at = NOW()
  WHERE id = job_id;
  
  RETURN TRUE;
END;
$$;
-- Create "battery_optimization_summary" view
CREATE VIEW "battery_optimization_summary" (
  "id",
  "user_id",
  "customer_name",
  "job_card",
  "job_date",
  "battery_spec",
  "series_count",
  "parallel_count",
  "tolerance",
  "created_at",
  "updated_at",
  "total_cells",
  "avg_capacity_mah",
  "min_capacity_mah",
  "max_capacity_mah"
) AS SELECT job.id,
    job.user_id,
    job.customer_name,
    job.job_card,
    job.job_date,
    job.battery_spec,
    job.series_count,
    job.parallel_count,
    job.tolerance,
    job.created_at,
    job.updated_at,
    count(cell.id) AS total_cells,
    COALESCE(avg(cell.capacity_mah), 0::numeric) AS avg_capacity_mah,
    COALESCE(min(cell.capacity_mah), 0::numeric) AS min_capacity_mah,
    COALESCE(max(cell.capacity_mah), 0::numeric) AS max_capacity_mah
   FROM battery_optimization_jobs job
     LEFT JOIN battery_cell_capacities cell ON job.id = cell.optimization_job_id
  GROUP BY job.id;
-- Create "branch_stock_snapshot" view
CREATE VIEW "branch_stock_snapshot" (
  "item_id",
  "location_id",
  "branch_id",
  "quantity",
  "updated_at"
) AS SELECT isl.item_id,
    isl.location_id,
    il.branch_id,
    isl.quantity,
    isl.updated_at
   FROM inventory_stock_levels isl
     JOIN inventory_locations il ON il.id = isl.location_id;
