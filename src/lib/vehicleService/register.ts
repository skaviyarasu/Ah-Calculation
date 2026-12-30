/**
 * Vehicle and unit register (vs_vehicles, vs_units). The normalising rules mirror the database
 * triggers, so a lookup finds what the database stored.
 */
import type { ServiceType, UnitKind, Unit, Vehicle } from './types.ts';

/** Registration / chassis number as stored: upper case, letters and digits only (null when empty). */
export const normalizeNumber = (value: string | null | undefined): string | null => {
  const v = (value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return v === '' ? null : v;
};

/** Sticker tag as stored: upper case, no spaces (null when empty). */
export const normalizeTag = (value: string | null | undefined): string | null => {
  const v = (value ?? '').trim().replace(/\s+/g, '').toUpperCase();
  return v === '' ? null : v;
};

/** Why a typed-in (pre-printed) tag is not accepted (null = fine). */
export function tagProblem(value: string | null | undefined): string | null {
  const tag = normalizeTag(value);
  if (!tag) return 'Enter the number on the sticker.';
  return /^[A-Z0-9][A-Z0-9-]{1,29}$/.test(tag) ? null : 'A tag is 2 to 30 letters, digits or dashes.';
}

/**
 * The address a sticker's QR points to: the configured base (VITE_STICKER_BASE_URL) when it is a
 * valid http(s) address, otherwise the app's own address. Stickers outlive deployments, so set the
 * base to an address that can be redirected when the app moves.
 */
export function stickerBaseUrl(configured: string | null | undefined, origin: string): string {
  const value = (configured ?? '').trim();
  if (/^https?:\/\//i.test(value)) {
    try {
      new URL(value);
      return value.replace(/\/+$/, '');
    } catch {
      // fall through to the app's own address
    }
  }
  return origin.replace(/\/+$/, '');
}

/** What a sticker's QR holds: the base address with ?unit=TAG. */
export const unitQrUrl = (tag: string, origin: string): string => `${origin.replace(/\/+$/, '')}/?unit=${encodeURIComponent(tag)}`;

/** The tag in a scanned QR: our URL (?unit=TAG) or the bare tag of a pre-printed sticker. */
export function tagFromScan(text: string): string | null {
  const raw = text.trim();
  if (/^https?:\/\//i.test(raw)) {
    try {
      return normalizeTag(new URL(raw).searchParams.get('unit'));
    } catch {
      return null;
    }
  }
  return normalizeTag(raw);
}

export const UNIT_KINDS: UnitKind[] = ['battery_pack', 'controller', 'charger', 'motor', 'other'];

export const UNIT_KIND_LABEL: Record<UnitKind, string> = {
  battery_pack: 'Battery pack',
  controller: 'Controller',
  charger: 'Charger',
  motor: 'Motor',
  other: 'Other',
};

/** KAN-122: a problem type or general check fits a unit when it is for every kind (null) or for that kind. */
export const fitsUnitKind = (item: { unit_kind: UnitKind | null }, kind: UnitKind | null | undefined): boolean =>
  item.unit_kind === null || item.unit_kind === (kind ?? null);

/** KAN-122: the problem types a job card may use: its service type's, for every kind or for its unit's kind. */
export const problemTypesFor = <T extends { service_type_id: string; unit_kind: UnitKind | null }>(
  types: T[],
  serviceTypeId: string,
  unitKind: UnitKind | null | undefined,
): T[] => types.filter((t) => t.service_type_id === serviceTypeId && fitsUnitKind(t, unitKind));

/** KAN-122: "Charger" for a component, "All components" for null. */
export const componentLabel = (kind: UnitKind | null): string => (kind ? UNIT_KIND_LABEL[kind] : 'All components');

/** The usual kind of unit for a service type (by its prefix). */
export const defaultUnitKind = (serviceTypeCode: string | null | undefined): UnitKind =>
  serviceTypeCode === 'BS' ? 'battery_pack' : serviceTypeCode === 'ES' ? 'controller' : 'other';

/**
 * The service type this unit normally goes to, when it is not the one chosen: a controller, charger or motor on Battery
 * service, or a battery pack on Electronics service. The type of a job card cannot change later, and with the wrong one
 * it gets no checklist. Null = nothing to warn about.
 */
export function betterServiceType<T extends Pick<ServiceType, 'code' | 'active'>>(chosen: T | null, kind: UnitKind | null | undefined, types: T[]): T | null {
  const code = chosen?.code === 'BS' && (kind === 'controller' || kind === 'charger' || kind === 'motor') ? 'ES' : chosen?.code === 'ES' && kind === 'battery_pack' ? 'BS' : null;
  return code ? (types.find((t) => t.code === code && t.active) ?? null) : null;
}

/** "TN01AB1234" or "Chassis MB123456". */
export const vehicleNumber = (v: Pick<Vehicle, 'registration_type' | 'reg_no' | 'chassis_no'>): string =>
  v.registration_type === 'registered' ? (v.reg_no ?? '') : `Chassis ${v.chassis_no ?? ''}`;

/** "U-000012 · Battery pack · 60V pack". */
export const unitLabel = (u: Pick<Unit, 'tag_no' | 'kind' | 'description'>): string =>
  [u.tag_no, UNIT_KIND_LABEL[u.kind], u.description].filter(Boolean).join(' · ');

/** The printed sticker still has to go on the unit. */
export const needsSticker = (u: Pick<Unit, 'label_printed_at'> | null | undefined): boolean => Boolean(u) && !u!.label_printed_at;
