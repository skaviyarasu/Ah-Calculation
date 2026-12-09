-- atlas:import ../functions/update_bill_totals.sql
-- atlas:import ../tables/bill_items.sql

-- create trigger "trigger_update_bill_totals"
CREATE TRIGGER "trigger_update_bill_totals" AFTER DELETE OR INSERT OR UPDATE ON "bill_items" FOR EACH ROW EXECUTE FUNCTION "update_bill_totals"();
