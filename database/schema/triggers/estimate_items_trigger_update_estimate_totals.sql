-- atlas:import ../functions/update_estimate_totals.sql
-- atlas:import ../tables/estimate_items.sql

-- create trigger "trigger_update_estimate_totals"
CREATE TRIGGER "trigger_update_estimate_totals" AFTER DELETE OR INSERT OR UPDATE ON "estimate_items" FOR EACH ROW EXECUTE FUNCTION "update_estimate_totals"();
