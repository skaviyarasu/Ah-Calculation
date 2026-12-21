/**
 * IR spread of the cells placed in a pack (BR-MFG-002 3.0, KAN-169).
 *
 * IR is recorded at IR and voltage sorting as a range per cell (for example 10.0 to 10.5 mOhm).
 * The pack's spread is the highest range upper limit minus the lowest range lower limit; a cell
 * that would take it above the tolerance (reference data, start 1.0 mOhm) is not placed.
 * A spread of exactly the tolerance is allowed.
 */

export interface IrRange {
  /** mOhm */
  low: number;
  /** mOhm */
  high: number;
}

/** Spread in mOhm; 0 for no cells. */
export function irSpread(ranges: IrRange[]): number {
  if (!ranges.length) return 0;
  const lo = Math.min(...ranges.map((r) => r.low));
  const hi = Math.max(...ranges.map((r) => r.high));
  return round3(hi - lo);
}

/** Rounding to 0.001 mOhm keeps 11.0 - 10.0 exactly 1.0 against a 1.0 tolerance. */
const round3 = (x: number) => Math.round(x * 1000) / 1000;

export function withinTolerance(ranges: IrRange[], toleranceMohm: number): boolean {
  return irSpread(ranges) <= round3(toleranceMohm);
}

export interface PlaceCheck {
  ok: boolean;
  spreadAfter: number;
  reason: string | null;
}

/** Can a cell with this range join the cells already placed? */
export function canPlace(placed: IrRange[], candidate: IrRange, toleranceMohm: number): PlaceCheck {
  const spreadAfter = irSpread([...placed, candidate]);
  const ok = spreadAfter <= round3(toleranceMohm);
  return {
    ok,
    spreadAfter,
    reason: ok ? null : `IR spread would be ${spreadAfter.toFixed(1)} mOhm, above the ${toleranceMohm.toFixed(1)} mOhm tolerance`,
  };
}
