import { useEffect, useState } from 'react';
import { vehicleService } from '../lib/supabase';
import { withServiceAdmin } from '../lib/moduleAccess.ts';

const NONE = { canView: false, canManageJobCards: false, canRecordCharges: false, canManageSetup: false, canRecordOwnWork: false, canSeeCost: false, isServiceAdmin: false };

/**
 * Vehicle service access for the signed-in user (database/schema, migration 20261209083148_vehicle_service):
 *   canView            - see job cards (service advisor, accountant, admin)
 *   canManageJobCards  - create job cards, problems and stage logs (service advisor, admin)
 *   canRecordCharges   - spares and labour, close (accountant, admin)
 *   canManageSetup     - stages and technicians (admin)
 *   canRecordOwnWork   - My work: own stages and problems (service technician, admin; KAN-106)
 *   canSeeCost         - technician cost and earnings (accountant, admin; KAN-111)
 *   isServiceAdmin     - reopen, move back a phase, close without delivery (admin_service, admin; KAN-167)
 * Admins always get all of them, even before the vehicle service migration has been applied.
 */
export function useVehicleServiceAccess(isAdmin, roleLoading) {
  const [access, setAccess] = useState(NONE);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (roleLoading) return;
    let cancelled = false;
    const all = (value) => ({ canView: value, canManageJobCards: value, canRecordCharges: value, canManageSetup: value, canRecordOwnWork: value, canSeeCost: value, isServiceAdmin: value });
    (async () => {
      try {
        const fromDb = await vehicleService.getAccess();
        if (!cancelled) {
          // KAN-217: Service admin also opens the module (view job cards).
          setAccess(isAdmin ? all(true) : withServiceAdmin(fromDb));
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
