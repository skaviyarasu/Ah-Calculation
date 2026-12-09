-- atlas:import ../functions/update_bill_paid_amount.sql
-- atlas:import ../tables/bill_payments.sql

-- create trigger "trigger_update_bill_paid_amount"
CREATE TRIGGER "trigger_update_bill_paid_amount" AFTER DELETE OR INSERT OR UPDATE ON "bill_payments" FOR EACH ROW EXECUTE FUNCTION "update_bill_paid_amount"();
