import { useEffect, useState } from 'react';
import { billing } from '../lib/supabase';

/**
 * Billing access for the signed-in user (migration 20270101090000_billing):
 *   canBill  - fill in the Busy invoice of a dispatch (bill_dispatches: Accountant role, admin)
 *   canPrice - sales admin: sees the list, sets the price of a customer work order
 */
export function useBillingAccess(isAdmin, roleLoading) {
  const [access, setAccess] = useState({ canBill: false, canPrice: false });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (roleLoading) return;
    let cancelled = false;
    (async () => {
      const fromDb = await billing.getAccess().catch(() => ({ canBill: false, canPrice: false }));
      if (cancelled) return;
      setAccess(isAdmin ? { canBill: true, canPrice: true } : fromDb);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [isAdmin, roleLoading]);

  return { ...access, loading };
}
