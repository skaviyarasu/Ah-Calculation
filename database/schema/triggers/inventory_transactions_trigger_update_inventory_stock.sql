-- atlas:import ../functions/apply_inventory_transaction.sql
-- atlas:import ../tables/inventory_transactions.sql

-- create trigger "trigger_update_inventory_stock"
CREATE TRIGGER "trigger_update_inventory_stock" AFTER INSERT ON "inventory_transactions" FOR EACH ROW EXECUTE FUNCTION "apply_inventory_transaction"();
