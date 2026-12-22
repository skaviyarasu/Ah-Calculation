import { describe, expect, it } from 'vitest';
import { roleAccessWarnings, withGradingAdmin, withSalesAdmin, withServiceAdmin } from '../../src/lib/moduleAccess.ts';

// KAN-217: a module's admin right also opens that module; Admin Studio warns about unclear roles.
describe('module admin opens its module (KAN-217)', () => {
  it('service admin can view job cards, nothing else added', () => {
    const a = withServiceAdmin({ canView: false, isServiceAdmin: true, canManageJobCards: false });
    expect(a.canView).toBe(true);
    expect(a.canManageJobCards).toBe(false);
    expect(withServiceAdmin({ canView: false, isServiceAdmin: false }).canView).toBe(false);
  });

  it('sales admin uses the sales screens', () => {
    expect(withSalesAdmin({ canUse: false, canManage: false, canAdmin: true })).toEqual({ canUse: true, canManage: false, canAdmin: true });
    expect(withSalesAdmin({ canUse: false, canAdmin: false }).canUse).toBe(false);
  });

  it('cell grading admin can group cells', () => {
    expect(withGradingAdmin({ canManageRules: false, canProcessReports: false, canAdmin: true }).canProcessReports).toBe(true);
    expect(withGradingAdmin({ canProcessReports: false, canAdmin: false }).canProcessReports).toBe(false);
  });

  it('warns about a role with no rights that users hold', () => {
    expect(roleAccessWarnings([], 1)[0]).toMatch(/no rights, but 1 user holds it/);
    expect(roleAccessWarnings([], 0)).toEqual([]);
  });

  it('warns about an admin right without a view right, per module', () => {
    const w = roleAccessWarnings([{ permission: 'admin_service', resource: 'vehicle_service' }], 1);
    expect(w).toHaveLength(1);
    expect(w[0]).toMatch(/Vehicle service admin/);
    expect(roleAccessWarnings([{ permission: 'admin_service', resource: 'vehicle_service' }, { permission: 'view_job_cards', resource: 'vehicle_service' }], 1)).toEqual([]);
    expect(roleAccessWarnings([{ permission: 'admin_cell_grading', resource: 'cell_grouping' }, { permission: 'process_grading_reports', resource: 'cell_grouping' }], 1)).toEqual([]);
    expect(roleAccessWarnings([{ permission: 'admin_sales', resource: 'sales' }], 2)[0]).toMatch(/Sales admin/);
  });
});
