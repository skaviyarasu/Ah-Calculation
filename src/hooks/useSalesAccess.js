import { useEffect, useState } from 'react';
import { priceCalculator } from '../lib/supabase';
import { withSalesAdmin } from '../lib/moduleAccess.ts';

/**
 * KAN-139: sales price calculator access for the signed-in user (migration 20261215090000_price_calculator):
 *   canUse    - Price calculator (Sales role, admin)
 *   canManage - Dealer prices: packs, dealers and prices (admin)
 *   canAdmin  - Sales admin: all leads, assigning, team views, targets, plan approval (admin_sales, admin; KAN-167)
 */
export function useSalesAccess(isAdmin, roleLoading) {
  const [access, setAccess] = useState({ canUse: false, canManage: false, canAdmin: false });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (roleLoading) return;
    let cancelled = false;
    (async () => {
      try {
        const fromDb = await priceCalculator.getAccess();
        if (!cancelled) setAccess(isAdmin ? { canUse: true, canManage: true, canAdmin: true } : withSalesAdmin({ ...fromDb, canAdmin: Boolean(fromDb.canAdmin) }) /* KAN-217 */);
      } catch (error) {
        console.error('Error checking price calculator access:', error);
        if (!cancelled) setAccess({ canUse: isAdmin, canManage: isAdmin, canAdmin: isAdmin });
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isAdmin, roleLoading]);

  return { ...access, loading };
}
