import { useEffect, useState } from 'react';
import { expoLeads } from '../lib/supabase';

/**
 * KAN-226: Marketing access for the signed-in user (migration 20261224100000_marketing_expo_leads):
 *   canRecord - record expo leads and see own leads (Marketing role, marketing admin, admin)
 *   canAdmin  - see and download everyone's expo leads (admin_marketing, admin)
 */
export function useMarketingAccess(isAdmin, roleLoading) {
  const [access, setAccess] = useState({ canRecord: false, canAdmin: false });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (roleLoading) return;
    let cancelled = false;
    (async () => {
      try {
        const fromDb = isAdmin ? { canRecord: true, canAdmin: true } : await expoLeads.getAccess();
        if (!cancelled) setAccess(fromDb);
      } catch (error) {
        console.error('Error checking marketing access:', error);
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
