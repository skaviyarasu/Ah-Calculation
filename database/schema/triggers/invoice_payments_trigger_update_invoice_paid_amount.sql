-- atlas:import ../functions/update_invoice_paid_amount.sql
-- atlas:import ../tables/invoice_payments.sql

-- create trigger "trigger_update_invoice_paid_amount"
CREATE TRIGGER "trigger_update_invoice_paid_amount" AFTER DELETE OR INSERT OR UPDATE ON "invoice_payments" FOR EACH ROW EXECUTE FUNCTION "update_invoice_paid_amount"();
