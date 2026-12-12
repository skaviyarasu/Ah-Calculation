import React, { useEffect, useState } from 'react';
import type { JobCard, Spare, VehicleServiceApi } from '../../lib/vehicleService/index.ts';
import { rupees, sparesLimitState } from '../../lib/vehicleService/index.ts';
import { Field, LinkButton, field } from './ui.tsx';

/**
 * KAN-123: the spares limit the customer agreed to (incl. GST), for service types where the technician picks
 * spares at repair. A spare that would cross it is not added; the technician's advisor gets an andon call,
 * asks the customer and raises the limit here.
 */
export function SparesLimit({
  card,
  spares,
  editable,
  busy,
  run,
  api,
}: {
  card: Pick<JobCard, 'id' | 'status' | 'spares_limit'>;
  spares: Spare[];
  /** A service advisor on an open job card. */
  editable: boolean;
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<boolean>;
  api: VehicleServiceApi;
}) {
  const limit = card.spares_limit ?? null;
  const state = sparesLimitState(limit, spares);
  const [value, setValue] = useState(limit === null ? '' : String(limit));
  useEffect(() => setValue(limit === null ? '' : String(limit)), [limit]);
  const amount = value.trim() === '' ? null : Number(value);
  const invalid = amount !== null && !(amount >= 0);

  return (
    <section className="genie-card">
      <h3 className="genie-card-title">Spares limit</h3>
      <p className="text-xs text-genie-text-secondary">
        The technician picks spares from the price list while repairing, and they are billed after. Agree an upper limit (incl. GST) with the customer when they
        approve: a spare that would cross it is not added, and you get an andon call to ask the customer.
      </p>
      <p className="text-sm text-genie-text">
        {state.limit === null ? (
          <>No limit agreed · spares so far {rupees(state.used)}</>
        ) : (
          <>
            Spares so far <span className="font-medium">{rupees(state.used)}</span> of <span className="font-medium">{rupees(state.limit)}</span>
            <span className={state.over ? 'text-genie-danger-fg' : 'text-genie-text-secondary'}> · {state.over ? 'over the limit' : `${rupees(state.left ?? 0)} left`}</span>
          </>
        )}
      </p>
      {editable && card.status === 'open' && (
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Spares limit ₹ (incl. GST)" className="basis-48">
            <input className={field} type="number" min={0} step={1} value={value} onChange={(e) => setValue(e.target.value)} placeholder="No limit" />
          </Field>
          <button
            type="button"
            className="genie-btn-secondary"
            disabled={busy || invalid || amount === limit}
            onClick={() => run(() => api.updateJobCard(card.id, { spares_limit: amount }))}
          >
            Save limit
          </button>
          {limit !== null && (
            <LinkButton disabled={busy} onClick={() => run(() => api.updateJobCard(card.id, { spares_limit: null }))}>
              No limit
            </LinkButton>
          )}
        </div>
      )}
    </section>
  );
}
