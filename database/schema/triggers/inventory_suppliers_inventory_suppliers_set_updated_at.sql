-- atlas:import ../functions/set_updated_at.sql
-- atlas:import ../tables/inventory_suppliers.sql

-- create trigger "inventory_suppliers_set_updated_at"
CREATE TRIGGER "inventory_suppliers_set_updated_at" BEFORE UPDATE ON "inventory_suppliers" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();
