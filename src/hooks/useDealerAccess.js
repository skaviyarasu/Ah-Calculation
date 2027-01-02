import { useEffect, useState } from 'react';
import { dealers } from '../lib/supabase';

/**
 * Dealers access for the signed-in user (migration 20270102110000_dealers):
 *   isDealer  - Dealer role: My batteries
 *   canManage - sales admin, administrator: all dealers, their logins, cancel a sale
 */
export function useDealerAccess(isAdmin, roleLoading) {
  const [access, setAccess] = useState({ isDealer: false, canManage: false });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (roleLoading) return;
    let cancelled = false;
    (async () => {
      const fromDb = await dealers.getAccess().catch(() => ({ isDealer: false, canManage: false }));
      if (cancelled) return;
      setAccess(isAdmin ? { isDealer: false, canManage: true } : fromDb);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [isAdmin, roleLoading]);

  return { ...access, loading };
}
