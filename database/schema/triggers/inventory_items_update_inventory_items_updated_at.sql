-- atlas:import ../functions/update_inventory_items_updated_at.sql
-- atlas:import ../tables/inventory_items.sql

-- create trigger "update_inventory_items_updated_at"
CREATE TRIGGER "update_inventory_items_updated_at" BEFORE UPDATE ON "inventory_items" FOR EACH ROW EXECUTE FUNCTION "update_inventory_items_updated_at"();
