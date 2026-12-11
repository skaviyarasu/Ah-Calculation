import React, { useState } from 'react';
import type { ComebackSource, Problem, VehicleServiceApi } from '../../lib/vehicleService/index.ts';
import { COMEBACK_LABEL } from '../../lib/vehicleService/index.ts';
import { Field, LinkButton, field, formatDateTime } from './ui.tsx';

type Run = (action: () => Promise<unknown>) => Promise<boolean>;

/** Comeback flag on a problem (KAN-102): confirm (starts problem solving) or dismiss with a reason. */
export function ComebackPanel({
  problem,
  source,
  editable,
  busy,
  run,
  api,
}: {
  problem: Problem;
  source: ComebackSource | null;
  editable: boolean;
  busy: boolean;
  run: Run;
  api: VehicleServiceApi;
}) {
  const [dismissing, setDismissing] = useState(false);
  const [note, setNote] = useState('');
  const [started, setStarted] = useState(false);
  const state = problem.comeback_state;
  if (!state) return null;
  const earlier = source ? `${source.description} on ${source.job_card_no}${source.delivered_at ? `, delivered ${formatDateTime(source.delivered_at)}` : ''}` : 'an earlier job card';
  const tone =
    state === 'suggested'
      ? 'border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg'
      : state === 'confirmed'
        ? 'border-[rgba(211,47,47,0.4)] bg-[#fdecec] text-genie-danger-fg'
        : 'border-genie-border bg-genie-muted text-genie-text-secondary';
  return (
    <div className={`mt-3 flex flex-col gap-2 rounded-genie-md border px-3 py-2 text-sm ${tone}`}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-medium">↩ {COMEBACK_LABEL[state]}</span>
        <span>
          Same problem type as {earlier}.{problem.comeback_note && ` ${problem.comeback_note}`}
        </span>
        {state === 'suggested' && editable && !dismissing && (
          <span className="ml-auto flex gap-2">
            <button
              type="button"
              className="genie-btn-primary"
              disabled={busy}
              title="Counts against the earlier job and starts a problem-solving record linked to both"
              onClick={async () => {
                if (await run(() => api.decideComeback(problem.id, true, null))) setStarted(true);
              }}
            >
              Confirm comeback
            </button>
            <LinkButton disabled={busy} onClick={() => setDismissing(true)}>
              Not a comeback
            </LinkButton>
          </span>
        )}
      </div>
      {started && <span className="text-xs">A problem-solving record was started; find it under Problem solving.</span>}
      {dismissing && (
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Why it is not a comeback" className="min-w-[260px] flex-1">
            <input className={field} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Different cause: damaged by the customer" />
          </Field>
          <button
            type="button"
            className="genie-btn-secondary"
            disabled={busy || !note.trim()}
            onClick={async () => {
              if (await run(() => api.decideComeback(problem.id, false, note.trim()))) setDismissing(false);
            }}
          >
            Save
          </button>
          <LinkButton onClick={() => setDismissing(false)}>Cancel</LinkButton>
        </div>
      )}
    </div>
  );
}
