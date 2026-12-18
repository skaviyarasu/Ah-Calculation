/** A menu group as MainApp builds it: only the pages the signed-in person may open. */
export interface MenuGroup {
  items: { id: string }[];
}

/**
 * KAN-112 / KAN-168: the page to show when the open page is not in the person's menu (any more):
 * Job Optimizer when they may use it (laptop only, KAN-114), else the first page in their menu;
 * null when the menu is empty (the app then says to ask the administrator for access).
 */
export function landingView(groups: MenuGroup[], touchOnly: boolean): string | null {
  const ids = groups.flatMap((g) => g.items.map((i) => i.id));
  if (!touchOnly && ids.includes('ah-balancer')) return 'ah-balancer';
  return ids[0] ?? null;
}
