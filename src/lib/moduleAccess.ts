/**
 * KAN-217: a module's admin right also opens that module.
 *
 * KAN-167 added admin rights per module (admin_service, admin_sales, admin_cell_grading), but on their own they
 * opened nothing: the menu and pages still needed the module's view right. A role given only "Service admin"
 * saw no service screens. These helpers apply the rule on screen; the database applies the same rule in
 * vehicle_service_can and sp_can (migration 20261222100000_module_admin_opens_module). Cell grading's database
 * checks already let the grading admin in (cell_grouping_is_admin).
 */

export interface ServiceAccessFlags {
  canView: boolean;
  isServiceAdmin: boolean;
  [key: string]: boolean;
}

/** Service admin (admin_service) can also view job cards. */
export function withServiceAdmin<T extends ServiceAccessFlags>(access: T): T {
  return { ...access, canView: access.canView || access.isServiceAdmin };
}

/** Sales admin (admin_sales) can also use the sales screens (use_price_calculator). */
export function withSalesAdmin<T extends { canUse: boolean; canAdmin: boolean }>(access: T): T {
  return { ...access, canUse: access.canUse || access.canAdmin };
}

/** Cell grading admin (admin_cell_grading) can also group cells (process_grading_reports). */
export function withGradingAdmin<T extends { canProcessReports: boolean; canAdmin: boolean }>(access: T): T {
  return { ...access, canProcessReports: access.canProcessReports || access.canAdmin };
}

/** For each module: its admin right and the rights that open the module (any one is enough). */
export const MODULE_ADMIN_RIGHTS: { module: string; resource: string; admin: string; opens: string[] }[] = [
  { module: 'Vehicle service', resource: 'vehicle_service', admin: 'admin_service', opens: ['view_job_cards', 'record_own_work'] },
  { module: 'Sales', resource: 'sales', admin: 'admin_sales', opens: ['use_price_calculator'] },
  { module: 'Cell grading', resource: 'cell_grouping', admin: 'admin_cell_grading', opens: ['process_grading_reports', 'manage_grouping_rules'] },
  { module: 'Marketing', resource: 'marketing', admin: 'admin_marketing', opens: ['record_expo_leads'] },
  { module: 'Production', resource: 'production', admin: 'admin_production', opens: ['record_production', 'manage_work_orders'] },
];

/**
 * Warnings for a role in Admin Studio.
 * - granted: the role's rights as { permission, resource } (from role_permissions).
 * - userCount: how many users hold the role.
 */
export function roleAccessWarnings(granted: { permission: string; resource: string | null }[], userCount: number): string[] {
  const has = (permission: string, resource: string) => granted.some((g) => g.permission === permission && g.resource === resource);
  const warnings: string[] = [];
  if (granted.length === 0 && userCount > 0) {
    warnings.push(`This role has no rights, but ${userCount === 1 ? '1 user holds it' : `${userCount} users hold it`}. They see nothing it is meant for. Tick the rights below.`);
  }
  for (const m of MODULE_ADMIN_RIGHTS) {
    if (has(m.admin, m.resource) && !m.opens.some((p) => has(p, m.resource))) {
      warnings.push(`${m.module} admin is ticked without a view right. It still opens ${m.module}, but tick the view right too so the role is clear.`);
    }
  }
  return warnings;
}
