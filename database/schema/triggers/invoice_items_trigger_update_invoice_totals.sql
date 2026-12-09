-- atlas:import ../functions/update_invoice_totals.sql
-- atlas:import ../tables/invoice_items.sql

-- create trigger "trigger_update_invoice_totals"
CREATE TRIGGER "trigger_update_invoice_totals" AFTER DELETE OR INSERT OR UPDATE ON "invoice_items" FOR EACH ROW EXECUTE FUNCTION "update_invoice_totals"();
