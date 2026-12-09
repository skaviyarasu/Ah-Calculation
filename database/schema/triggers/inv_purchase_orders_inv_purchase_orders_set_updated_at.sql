-- atlas:import ../functions/set_updated_at.sql
-- atlas:import ../tables/inv_purchase_orders.sql

-- create trigger "inv_purchase_orders_set_updated_at"
CREATE TRIGGER "inv_purchase_orders_set_updated_at" BEFORE UPDATE ON "inv_purchase_orders" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();
