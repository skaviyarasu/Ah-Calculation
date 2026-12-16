-- atlas:import ../functions/sp_orders_guard.sql
-- atlas:import ../tables/sp_orders.sql

-- create trigger "sp_orders_guard"
CREATE TRIGGER "sp_orders_guard" BEFORE UPDATE ON "sp_orders" FOR EACH ROW EXECUTE FUNCTION "sp_orders_guard"();
