-- KAN-90: allowed values for inventory code columns, and roles must exist in role_catalog.
-- Hosted was checked read-only on 10 Dec 2026: no variant values, every role is in role_catalog.
-- The two data statements below are safety nets for other databases; on hosted they change nothing.

-- an item without a status is active (the column default)
UPDATE "inventory_items" SET "status" = 'active' WHERE "status" IS NULL;
-- every role in use gets a catalog row (label = role) so the foreign keys can be added
INSERT INTO "role_catalog" ("role", "label")
SELECT r, r FROM (SELECT "role" AS r FROM "role_permissions" UNION SELECT "role" FROM "user_roles") AS used
ON CONFLICT ("role") DO NOTHING;

-- modify "inventory_items" table
ALTER TABLE "inventory_items" ALTER COLUMN "status" SET NOT NULL, ADD CONSTRAINT "inventory_items_category_check" CHECK (category = ANY (ARRAY['battery_cell'::text, 'component'::text, 'accessory'::text])), ADD CONSTRAINT "inventory_items_status_check" CHECK (status = ANY (ARRAY['active'::text, 'discontinued'::text, 'obsolete'::text])), ADD CONSTRAINT "inventory_items_unit_check" CHECK (unit = ANY (ARRAY['pcs'::text, 'set'::text, 'pair'::text, 'kg'::text, 'g'::text, 'm'::text, 'l'::text, 'ml'::text]));
-- modify "inventory_suppliers" table
ALTER TABLE "inventory_suppliers" ADD CONSTRAINT "inventory_suppliers_payment_method_check" CHECK (payment_method = ANY (ARRAY['cash'::text, 'bank_transfer'::text, 'cheque'::text, 'card'::text, 'online'::text, 'other'::text])), ADD CONSTRAINT "inventory_suppliers_status_check" CHECK (status = ANY (ARRAY['active'::text, 'inactive'::text, 'archived'::text]));
-- modify "inventory_transactions" table
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_reference_type_check" CHECK (reference_type = ANY (ARRAY['purchase_order'::text, 'goods_receipt'::text, 'job_card'::text, 'sale'::text, 'adjustment'::text, 'transfer'::text])), ADD CONSTRAINT "inventory_transactions_transaction_type_check" CHECK (transaction_type = ANY (ARRAY['in'::text, 'out'::text, 'adjustment'::text, 'transfer'::text]));
-- modify "role_permissions" table
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_fkey" FOREIGN KEY ("role") REFERENCES "role_catalog" ("role") ON UPDATE CASCADE ON DELETE RESTRICT;
-- modify "user_roles" table
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_fkey" FOREIGN KEY ("role") REFERENCES "role_catalog" ("role") ON UPDATE CASCADE ON DELETE RESTRICT;
