import { useEffect, useState } from 'react';
import { rbac } from '../lib/supabase';

/**
 * KAN-168: Pack manufacturing (Job Optimizer) only for roles given use_job_optimizer (creator, verifier by default).
 * Admins always have it.
 */
export function useJobOptimizerAccess(isAdmin, roleLoading) {
  const [canUse, setCanUse] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (roleLoading) return;
    let cancelled = false;
    (async () => {
      try {
        const fromDb = isAdmin || (await rbac.canUseJobOptimizer());
        if (!cancelled) setCanUse(Boolean(fromDb));
      } catch (error) {
        console.error('Error checking Job Optimizer access:', error);
        if (!cancelled) setCanUse(isAdmin);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isAdmin, roleLoading]);

  return { canUse, loading };
}
