-- atlas:import ../functions/set_updated_at.sql
-- atlas:import ../tables/purchase_orders.sql

-- create trigger "purchase_orders_set_updated_at"
CREATE TRIGGER "purchase_orders_set_updated_at" BEFORE UPDATE ON "purchase_orders" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();
