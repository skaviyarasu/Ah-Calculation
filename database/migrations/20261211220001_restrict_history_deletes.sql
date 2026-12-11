-- Modify "bank_reconciliations" table
ALTER TABLE "bank_reconciliations" DROP CONSTRAINT "bank_reconciliations_bank_account_id_fkey", ADD CONSTRAINT "bank_reconciliations_bank_account_id_fkey" FOREIGN KEY ("bank_account_id") REFERENCES "bank_accounts" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT;
-- Modify "bank_transactions" table
ALTER TABLE "bank_transactions" DROP CONSTRAINT "bank_transactions_bank_account_id_fkey", ADD CONSTRAINT "bank_transactions_bank_account_id_fkey" FOREIGN KEY ("bank_account_id") REFERENCES "bank_accounts" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT;
-- Modify "bill_payments" table
ALTER TABLE "bill_payments" DROP CONSTRAINT "bill_payments_bill_id_fkey", ADD CONSTRAINT "bill_payments_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "bills" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT;
-- Modify "branches" table
ALTER TABLE "branches" DROP CONSTRAINT "branches_organization_id_fkey", ADD CONSTRAINT "branches_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT;
-- Modify "inventory_transactions" table
ALTER TABLE "inventory_transactions" DROP CONSTRAINT "inventory_transactions_item_id_fkey", ADD CONSTRAINT "inventory_transactions_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT;
-- Modify "inventory_cost_layers" table
ALTER TABLE "inventory_cost_layers" DROP CONSTRAINT "inventory_cost_layers_item_id_fkey", DROP CONSTRAINT "inventory_cost_layers_purchase_transaction_id_fkey", ADD CONSTRAINT "inventory_cost_layers_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT, ADD CONSTRAINT "inventory_cost_layers_purchase_transaction_id_fkey" FOREIGN KEY ("purchase_transaction_id") REFERENCES "inventory_transactions" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT;
-- Modify "inventory_locations" table
ALTER TABLE "inventory_locations" DROP CONSTRAINT "inventory_locations_branch_id_fkey", ADD CONSTRAINT "inventory_locations_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT;
-- Modify "inventory_stock_levels" table
ALTER TABLE "inventory_stock_levels" DROP CONSTRAINT "inventory_stock_levels_item_id_fkey", DROP CONSTRAINT "inventory_stock_levels_location_id_fkey", ADD CONSTRAINT "inventory_stock_levels_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT, ADD CONSTRAINT "inventory_stock_levels_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "inventory_locations" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT;
-- Modify "invoice_payments" table
ALTER TABLE "invoice_payments" DROP CONSTRAINT "invoice_payments_invoice_id_fkey", ADD CONSTRAINT "invoice_payments_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT;
-- Modify "sales_transactions" table
ALTER TABLE "sales_transactions" DROP CONSTRAINT "sales_transactions_item_id_fkey", ADD CONSTRAINT "sales_transactions_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT;
-- Modify "vs_andon_calls" table
ALTER TABLE "vs_andon_calls" DROP CONSTRAINT "vs_andon_calls_job_card_id_fkey", ADD CONSTRAINT "vs_andon_calls_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT;
-- Modify "vs_customer_contacts" table
ALTER TABLE "vs_customer_contacts" DROP CONSTRAINT "vs_customer_contacts_job_card_id_fkey", ADD CONSTRAINT "vs_customer_contacts_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT;
-- Modify "vs_job_card_delivery_revisions" table
ALTER TABLE "vs_job_card_delivery_revisions" DROP CONSTRAINT "vs_job_card_delivery_revisions_job_card_id_fkey", ADD CONSTRAINT "vs_job_card_delivery_revisions_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT;
-- Modify "vs_job_card_deviations" table
ALTER TABLE "vs_job_card_deviations" DROP CONSTRAINT "vs_job_card_deviations_job_card_id_fkey", DROP CONSTRAINT "vs_job_card_deviations_stage_id_fkey", ADD CONSTRAINT "vs_job_card_deviations_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT, ADD CONSTRAINT "vs_job_card_deviations_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "vs_stages" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT;
-- Modify "vs_job_card_handovers" table
ALTER TABLE "vs_job_card_handovers" DROP CONSTRAINT "vs_job_card_handovers_job_card_id_fkey", ADD CONSTRAINT "vs_job_card_handovers_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT;
-- Modify "vs_job_card_phase_log" table
ALTER TABLE "vs_job_card_phase_log" DROP CONSTRAINT "vs_job_card_phase_log_job_card_id_fkey", ADD CONSTRAINT "vs_job_card_phase_log_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT;
-- Modify "vs_job_card_quality_checks" table
ALTER TABLE "vs_job_card_quality_checks" DROP CONSTRAINT "vs_job_card_quality_checks_job_card_id_fkey", ADD CONSTRAINT "vs_job_card_quality_checks_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT;
-- Modify "vs_job_card_quotations" table
ALTER TABLE "vs_job_card_quotations" DROP CONSTRAINT "vs_job_card_quotations_job_card_id_fkey", ADD CONSTRAINT "vs_job_card_quotations_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT;
-- Modify "vs_job_card_stage_logs" table
ALTER TABLE "vs_job_card_stage_logs" DROP CONSTRAINT "vs_job_card_stage_logs_job_card_id_fkey", ADD CONSTRAINT "vs_job_card_stage_logs_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT;
-- Modify "vs_job_card_waits" table
ALTER TABLE "vs_job_card_waits" DROP CONSTRAINT "vs_job_card_waits_job_card_id_fkey", ADD CONSTRAINT "vs_job_card_waits_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT;
