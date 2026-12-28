import { useEffect, useState } from 'react';
import { production } from '../lib/supabase';

/**
 * KAN-231: Production access for the signed-in user (migration 20261224130000_production_tracking):
 *   canRecord - start and finish packs at the line stages (Production team, production admin, admin)
 *   canAdmin  - stage times, time corrections (admin_production, admin)
 *   canManageOrders - KAN-255: work orders and promised dates (Production planner, admin_production, admin)
 *   canView   - sees the production pages (any of the above)
 */
export function useProductionAccess(isAdmin, roleLoading) {
  const [access, setAccess] = useState({ canRecord: false, canAdmin: false, canManageOrders: false, canView: false });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (roleLoading) return;
    let cancelled = false;
    (async () => {
      try {
        const fromDb = isAdmin ? { canRecord: true, canAdmin: true, canManageOrders: true, canView: true } : await production.getAccess();
        if (!cancelled) setAccess(fromDb);
      } catch (error) {
        console.error('Error checking production access:', error);
        if (!cancelled) setAccess({ canRecord: isAdmin, canAdmin: isAdmin, canManageOrders: isAdmin, canView: isAdmin });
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
