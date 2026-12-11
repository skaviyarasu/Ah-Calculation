/** Spares and labour charged on a job card, per problem and in total. */
import type { Labour, Spare } from './types.ts';

export interface ProblemCharges {
  problemId: string;
  spares: number;
  labour: number;
  /** Before GST. */
  total: number;
  /** GST on the lines (KAN-103). */
  gst: number;
  /** total + gst. */
  grandTotal: number;
}

export interface ChargeTotals {
  byProblem: Map<string, ProblemCharges>;
  spares: number;
  labour: number;
  total: number;
  gst: number;
  grandTotal: number;
}

const money = (x: number) => Math.round(x * 100) / 100;

export const spareAmount = (s: Pick<Spare, 'quantity' | 'unit_price'>): number => money(Number(s.quantity) * Number(s.unit_price));

export function chargeTotals(spares: Spare[], labour: Labour[]): ChargeTotals {
  const byProblem = new Map<string, ProblemCharges>();
  const row = (problemId: string) => {
    let r = byProblem.get(problemId);
    if (!r) {
      r = { problemId, spares: 0, labour: 0, total: 0, gst: 0, grandTotal: 0 };
      byProblem.set(problemId, r);
    }
    return r;
  };
  // GST per line, rounded like the database: round(amount × (1 + gst/100), 2) − amount.
  const gstOf = (amount: number, pct: number | undefined) => money(amount * (1 + Number(pct ?? 0) / 100)) - amount;
  for (const s of spares) {
    const r = row(s.problem_id);
    const a = spareAmount(s);
    r.spares += a;
    r.gst += gstOf(a, s.gst_pct);
  }
  for (const l of labour) {
    const r = row(l.problem_id);
    r.labour += Number(l.amount);
    r.gst += gstOf(Number(l.amount), l.gst_pct);
  }
  let sp = 0;
  let lb = 0;
  let gst = 0;
  for (const r of byProblem.values()) {
    r.spares = money(r.spares);
    r.labour = money(r.labour);
    r.gst = money(r.gst);
    r.total = money(r.spares + r.labour);
    r.grandTotal = money(r.total + r.gst);
    sp += r.spares;
    lb += r.labour;
    gst += r.gst;
  }
  return { byProblem, spares: money(sp), labour: money(lb), total: money(sp + lb), gst: money(gst), grandTotal: money(sp + lb + gst) };
}

export function formatMoney(x: number): string {
  return x.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
