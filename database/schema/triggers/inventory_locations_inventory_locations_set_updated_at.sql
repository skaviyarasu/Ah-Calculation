-- atlas:import ../functions/set_updated_at.sql
-- atlas:import ../tables/inventory_locations.sql

-- create trigger "inventory_locations_set_updated_at"
CREATE TRIGGER "inventory_locations_set_updated_at" BEFORE UPDATE ON "inventory_locations" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();
