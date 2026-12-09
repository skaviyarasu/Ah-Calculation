/** Spares and labour charged on a job card, per problem and in total. */
import type { Labour, Spare } from './types.ts';

export interface ProblemCharges {
  problemId: string;
  spares: number;
  labour: number;
  total: number;
}

export interface ChargeTotals {
  byProblem: Map<string, ProblemCharges>;
  spares: number;
  labour: number;
  total: number;
}

const money = (x: number) => Math.round(x * 100) / 100;

export const spareAmount = (s: Pick<Spare, 'quantity' | 'unit_price'>): number => money(Number(s.quantity) * Number(s.unit_price));

export function chargeTotals(spares: Spare[], labour: Labour[]): ChargeTotals {
  const byProblem = new Map<string, ProblemCharges>();
  const row = (problemId: string) => {
    let r = byProblem.get(problemId);
    if (!r) {
      r = { problemId, spares: 0, labour: 0, total: 0 };
      byProblem.set(problemId, r);
    }
    return r;
  };
  for (const s of spares) row(s.problem_id).spares += spareAmount(s);
  for (const l of labour) row(l.problem_id).labour += Number(l.amount);
  let sp = 0;
  let lb = 0;
  for (const r of byProblem.values()) {
    r.spares = money(r.spares);
    r.labour = money(r.labour);
    r.total = money(r.spares + r.labour);
    sp += r.spares;
    lb += r.labour;
  }
  return { byProblem, spares: money(sp), labour: money(lb), total: money(sp + lb) };
}

export function formatMoney(x: number): string {
  return x.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
