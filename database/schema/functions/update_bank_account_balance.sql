-- atlas:import ../tables/bank_accounts.sql
-- atlas:import ../tables/bank_transactions.sql

-- create "update_bank_account_balance" function
CREATE FUNCTION "update_bank_account_balance" () RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  current_bal NUMERIC;
BEGIN
  -- Calculate current balance
  SELECT COALESCE(opening_balance, 0) + COALESCE((
    SELECT SUM(
      CASE 
        WHEN transaction_type IN ('deposit', 'interest') THEN amount
        WHEN transaction_type IN ('withdrawal', 'fee') THEN -amount
        ELSE 0
      END
    )
    FROM bank_transactions
    WHERE bank_account_id = NEW.bank_account_id
  ), 0)
  INTO current_bal
  FROM bank_accounts
  WHERE id = NEW.bank_account_id;
  
  -- Update bank account balance
  UPDATE bank_accounts
  SET current_balance = current_bal,
      updated_at = NOW()
  WHERE id = NEW.bank_account_id;
  
  -- Update transaction balance_after
  UPDATE bank_transactions
  SET balance_after = current_bal
  WHERE id = NEW.id;
  
  RETURN NEW;
END;
$$;
