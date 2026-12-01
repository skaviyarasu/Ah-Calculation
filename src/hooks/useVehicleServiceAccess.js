import { useEffect, useState } from 'react';
import { vehicleService } from '../lib/supabase';

const NONE = { canView: false, canManageJobCards: false, canRecordCharges: false, canManageSetup: false };

/**
 * Vehicle service access for the signed-in user (database/26_vehicle_service.sql):
 *   canView            - see job cards (service advisor, accountant, admin)
 *   canManageJobCards  - create job cards, problems and stage logs (service advisor, admin)
 *   canRecordCharges   - spares and labour, close (accountant, admin)
 *   canManageSetup     - stages and technicians (admin)
 * Admins always get all of them, even before migration 26 has been run.
 */
export function useVehicleServiceAccess(isAdmin, roleLoading) {
  const [access, setAccess] = useState(NONE);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (roleLoading) return;
    let cancelled = false;
    const all = (value) => ({ canView: value, canManageJobCards: value, canRecordCharges: value, canManageSetup: value });
    (async () => {
      try {
        const fromDb = await vehicleService.getAccess();
        if (!cancelled) {
          setAccess(isAdmin ? all(true) : fromDb);
        }
      } catch (error) {
        console.error('Error checking vehicle service access:', error);
        if (!cancelled) setAccess(all(isAdmin));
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
