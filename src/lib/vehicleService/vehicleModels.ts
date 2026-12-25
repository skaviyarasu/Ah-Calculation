/**
 * KAN-239: the make / model list kept by the service admin. The vehicle form picks from it, or types one not in the
 * list yet ("Other"); the vehicle keeps the text it was saved with, so renaming or retiring a model changes no vehicle.
 */
import type { VehicleModel } from './types.ts';

/** The DB's uniqueness key: case and outer spaces ignored. */
export const modelKey = (name: string): string => name.trim().toLowerCase();

/** The list model a saved make / model text matches (case and spaces ignored), or null. */
export function matchModel(value: string | null | undefined, models: VehicleModel[]): VehicleModel | null {
  if (!value || !value.trim()) return null;
  const k = modelKey(value);
  return models.find((m) => modelKey(m.name) === k) ?? null;
}

/** Models offered in the dropdown: the active ones by name, plus the vehicle's own model if it was retired since. */
export function pickableModels(models: VehicleModel[], current?: string | null): VehicleModel[] {
  const own = matchModel(current, models);
  return models.filter((m) => m.active || m.id === own?.id).sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

/** Why a new or renamed model cannot be saved, or null. */
export function modelNameProblem(name: string, models: VehicleModel[], id?: string): string | null {
  const t = name.trim();
  if (!t) return 'Type the make and model.';
  if (t.length > 120) return 'Keep it under 120 letters.';
  const same = models.find((m) => modelKey(m.name) === modelKey(t) && m.id !== id);
  if (same) return same.active ? `"${same.name}" is already in the list.` : `"${same.name}" is already in the list (retired): activate it instead.`;
  return null;
}

/**
 * Makes and models typed on vehicles ("Other") that the list does not have yet, most used first, with how many
 * vehicles carry each spelling group. Offered to the service admin to add.
 */
export function typedNotInList(typed: (string | null)[], models: VehicleModel[]): { name: string; vehicles: number }[] {
  const known = new Set(models.map((m) => modelKey(m.name)));
  const groups = new Map<string, Map<string, number>>();
  for (const raw of typed) {
    if (!raw || !raw.trim()) continue;
    const k = modelKey(raw);
    if (known.has(k)) continue;
    const spellings = groups.get(k) ?? new Map<string, number>();
    spellings.set(raw.trim(), (spellings.get(raw.trim()) ?? 0) + 1);
    groups.set(k, spellings);
  }
  return [...groups.values()]
    .map((spellings) => {
      const [name] = [...spellings.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
      return { name, vehicles: [...spellings.values()].reduce((s, n) => s + n, 0) };
    })
    .sort((a, b) => b.vehicles - a.vehicles || a.name.localeCompare(b.name));
}
