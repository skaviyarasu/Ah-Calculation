import React, { useMemo, useState } from 'react';
import type { AddMySpareResult, ComponentSpare, Spare } from '../../lib/vehicleService/index.ts';
import { matchesSpare, rupees, spareWithGst, sparesLimitState } from '../../lib/vehicleService/index.ts';
import { KindNotice, field } from './ui.tsx';

const SHOWN = 8;
const textButton = 'self-start py-2 text-sm font-semibold text-genie-primary underline-offset-2 hover:underline disabled:opacity-40';

/**
 * KAN-123: on My work, the technician adds each spare as they fit it, from the price list for the unit's
 * component. The price comes from the list. Over the customer's spares limit nothing is added and the advisor
 * is called (andon), so the customer is asked before the limit is crossed.
 */
export function MySpares({
  problemId,
  limit,
  priceList,
  cardSpares,
  busy,
  onAdd,
  onRemove,
}: {
  problemId: string;
  /** The job card's spares limit incl. GST; null = none. */
  limit: number | null;
  priceList: ComponentSpare[];
  /** Every spare on the job card (the limit counts them all). */
  cardSpares: Spare[];
  busy: boolean;
  onAdd: (priceItemId: string, quantity: number) => Promise<AddMySpareResult | null>;
  onRemove: (spareId: string) => void;
}) {
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<ComponentSpare | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [blocked, setBlocked] = useState<AddMySpareResult | null>(null);

  const mine = cardSpares.filter((s) => s.problem_id === problemId);
  const state = sparesLimitState(limit, cardSpares);
  const matches = useMemo(() => priceList.filter((s) => matchesSpare(s, query)), [priceList, query]);

  const close = () => {
    setPicking(false);
    setQuery('');
    setChosen(null);
    setQuantity(1);
  };

  const fit = async () => {
    if (!chosen) return;
    const result = await onAdd(chosen.id, quantity);
    if (!result) return;
    if (result.added) {
      setBlocked(null);
      close();
    } else {
      setBlocked(result);
    }
  };

  return (
    <div className="flex flex-col gap-2 rounded-genie-md border border-genie-border p-3 leading-[1.4]">
      <p className="text-sm font-semibold text-genie-text">Spares fitted</p>
      {mine.length === 0 ? (
        <p className="text-xs text-genie-text-secondary">None yet. Add each spare as you fit it.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {mine.map((s) => (
            <li key={s.id} className="flex items-center gap-2 text-sm text-genie-text">
              <span className="min-w-0 flex-1">
                {s.quantity} × {s.description}
                {s.part_no && <span className="text-genie-text-secondary"> · {s.part_no}</span>}
              </span>
              <span className="tabular-nums text-genie-text-secondary">{rupees(spareWithGst(s))}</span>
              {s.price_list_id && (
                <button type="button" className={textButton} disabled={busy} onClick={() => onRemove(s.id)} aria-label={`Remove ${s.description}`}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {state.limit !== null && (
        <p className={`text-xs ${state.over ? 'text-genie-danger-fg' : 'text-genie-text-secondary'}`}>
          Spares on this job card {rupees(state.used)} of the {rupees(state.limit)} the customer agreed (incl. GST)
        </p>
      )}

      {blocked && (
        <KindNotice
          title="Spares limit reached"
          next={`Next: ${blocked.andon ? 'your service advisor has been called and' : 'call your service advisor, who'} asks the customer. Add the spare again once the limit is raised.`}
        >
          This spare ({rupees(blocked.needed)}) would take the spares to {rupees(blocked.used + blocked.needed)}, over the {rupees(blocked.limit ?? 0)} the customer agreed.
        </KindNotice>
      )}

      {!picking ? (
        <button type="button" className="genie-btn-tap-secondary" disabled={busy || priceList.length === 0} onClick={() => setPicking(true)}>
          + Add spare
        </button>
      ) : chosen === null ? (
        <div className="flex flex-col gap-2">
          <input className={field} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search part name or number" aria-label="Search spares" autoFocus />
          {matches.length === 0 ? (
            <p className="text-xs text-genie-text-secondary">No spare on the price list matches. Ask the admin to add it.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {matches.slice(0, SHOWN).map((s) => (
                <button key={s.id} type="button" className="genie-choice text-left" onClick={() => setChosen(s)}>
                  <span className="font-medium">{s.description}</span>
                  <span className="text-genie-text-secondary">
                    {s.part_no ? ` · ${s.part_no}` : ''} · {rupees(s.unit_price)} + {s.gst_pct}% GST
                  </span>
                </button>
              ))}
              {matches.length > SHOWN && <p className="text-xs text-genie-text-secondary">{matches.length - SHOWN} more: type to narrow down.</p>}
            </div>
          )}
          <button type="button" className={textButton} onClick={close}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-genie-text">
            <span className="font-medium">{chosen.description}</span>
            {chosen.part_no && <span className="text-genie-text-secondary"> · {chosen.part_no}</span>}
          </p>
          <div className="flex items-center gap-3">
            <button type="button" className="genie-btn-tap-secondary w-12" aria-label="One less" disabled={busy || quantity <= 1} onClick={() => setQuantity((q) => Math.max(1, q - 1))}>
              −
            </button>
            <span className="min-w-8 text-center text-lg font-semibold tabular-nums text-genie-text" aria-live="polite">
              {quantity}
            </span>
            <button type="button" className="genie-btn-tap-secondary w-12" aria-label="One more" disabled={busy} onClick={() => setQuantity((q) => q + 1)}>
              +
            </button>
            <span className="ml-auto text-sm tabular-nums text-genie-text-secondary">{rupees(spareWithGst({ quantity, unit_price: chosen.unit_price, gst_pct: chosen.gst_pct }))}</span>
          </div>
          <button type="button" className="genie-btn-tap-secondary" disabled={busy} onClick={fit}>
            Fit {quantity} × {chosen.description}
          </button>
          <button type="button" className={textButton} onClick={() => setChosen(null)}>
            Back to the list
          </button>
        </div>
      )}
    </div>
  );
}
