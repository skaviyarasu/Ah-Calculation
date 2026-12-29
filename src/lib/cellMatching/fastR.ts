/**
 * LFP resistance with a fixed timing rule (KAN-169, gap item 1 of DATA-7).
 *
 * The machine-style `4Fast_R(mOhm)` of lfpConvert.ts takes the first rest row below 50 mA.
 * The tester logs a row about 1 s after the discharge stops and then about every 12 s, so that
 * row is sometimes still under current and sometimes not: similar cells came out near 2.5 or
 * near 6 mOhm, and a cell whose last step-3 rows were already at the about -40 mA tail came out
 * as 0. This rule reads every cell at the same moment:
 *
 *   V_DC_end = voltage of the last step-3 row still at full current (>= 90 % of the median)
 *   V_rest   = voltage of the first step-4 row at least 10 s after the last step-3 row, |I| < 50 mA
 *   I        = |median step-3 current| in A
 *   Fast_R   = (V_rest - V_DC_end) / I, in mOhm (mV / A), 2 decimals
 *
 * Since KAN-267 (29 Dec 2026) lfpConvert.ts uses this for 4Fast_R(mOhm) of newly converted raw files; results
 * saved before keep their old value (Rerun grades saved values).
 */
import type { Sample } from '../cellGrouping/lfpConvert.ts';
import { median } from './stats.ts';

export interface FastROptions {
  /** Share of the median step-3 current a row needs to count as full current. Default 0.9. */
  fullCurrentShare?: number;
  /** Seconds after the last step-3 row before a rest row may be used. Default 10. */
  minRestSeconds?: number;
  /** mA, |I| below this counts as no current. Default 50. */
  idleCurrent?: number;
  /** Step numbers of the discharge and the rest after it. Default 3 and 4. */
  dischargeStep?: number;
  restStep?: number;
}

export interface FastRResult {
  /** mOhm, 2 decimals; null when it cannot be worked out (see reason). */
  value: number | null;
  vDcEnd: number | null;
  vRest: number | null;
  /** A, sign dropped. */
  amps: number | null;
  /** Seconds between the last step-3 row and the rest row used. */
  restSeconds: number | null;
  reason: string | null;
}

const round2 = (x: number) => Math.round(x * 100) / 100;

export function fixedFastR(samples: Sample[], opts: FastROptions = {}): FastRResult {
  const { fullCurrentShare = 0.9, minRestSeconds = 10, idleCurrent = 50, dischargeStep = 3, restStep = 4 } = opts;
  const none = (reason: string): FastRResult => ({ value: null, vDcEnd: null, vRest: null, amps: null, restSeconds: null, reason });
  const dc = samples.filter((s) => s.step === dischargeStep);
  const rest = samples.filter((s) => s.step === restStep);
  if (!dc.length) return none(`No step ${dischargeStep} rows`);
  if (!rest.length) return none(`No step ${restStep} rows`);
  const medianMa = Math.abs(median(dc.map((s) => s.i)));
  if (!(medianMa > 0)) return none('Discharge current is 0');
  const full = [...dc].reverse().find((s) => Math.abs(s.i) >= medianMa * fullCurrentShare);
  if (!full) return none('No discharge row at full current');
  const stop = dc[dc.length - 1];
  const after = rest.find((s) => s.t - stop.t >= minRestSeconds && Math.abs(s.i) < idleCurrent);
  if (!after) return none(`No rest row ${minRestSeconds} s or more after the discharge with current below ${idleCurrent} mA`);
  const amps = medianMa / 1000;
  return {
    value: round2((after.v - full.v) / amps),
    vDcEnd: full.v,
    vRest: after.v,
    amps,
    restSeconds: after.t - stop.t,
    reason: null,
  };
}
