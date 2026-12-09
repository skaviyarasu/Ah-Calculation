-- atlas:import ../functions/update_cost_layers_on_purchase.sql
-- atlas:import ../tables/inventory_transactions.sql

-- create trigger "trigger_update_cost_layers_on_purchase"
CREATE TRIGGER "trigger_update_cost_layers_on_purchase" AFTER INSERT ON "inventory_transactions" FOR EACH ROW EXECUTE FUNCTION "update_cost_layers_on_purchase"();
