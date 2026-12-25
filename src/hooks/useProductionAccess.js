import { useEffect, useState } from 'react';
import { production } from '../lib/supabase';

/**
 * KAN-231: Production access for the signed-in user (migration 20261224130000_production_tracking):
 *   canRecord - start and finish packs at the line stages (Production team, production admin, admin)
 *   canAdmin  - work orders, promised dates, stage times, time corrections (admin_production, admin)
 */
export function useProductionAccess(isAdmin, roleLoading) {
  const [access, setAccess] = useState({ canRecord: false, canAdmin: false });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (roleLoading) return;
    let cancelled = false;
    (async () => {
      try {
        const fromDb = isAdmin ? { canRecord: true, canAdmin: true } : await production.getAccess();
        if (!cancelled) setAccess(fromDb);
      } catch (error) {
        console.error('Error checking production access:', error);
        if (!cancelled) setAccess({ canRecord: isAdmin, canAdmin: isAdmin });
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
