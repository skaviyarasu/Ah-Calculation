-- atlas:import ../functions/update_bank_account_balance.sql
-- atlas:import ../tables/bank_transactions.sql

-- create trigger "trigger_update_bank_account_balance"
CREATE TRIGGER "trigger_update_bank_account_balance" AFTER INSERT OR UPDATE ON "bank_transactions" FOR EACH ROW EXECUTE FUNCTION "update_bank_account_balance"();
