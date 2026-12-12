import React, { useState } from 'react';
import type { ComebackSource, Problem, ReworkCandidate, VehicleServiceApi } from '../../lib/vehicleService/index.ts';
import { COMEBACK_LABEL, canLinkRework, reworkLinkError } from '../../lib/vehicleService/index.ts';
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
          {state === 'suggested' ? 'Same problem type as' : 'Repeats'} {earlier}.{problem.comeback_note && ` ${problem.comeback_note}`}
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

/** KAN-115: link a rework the automatic comeback match missed to an earlier job card of the same vehicle or unit. */
export function ReworkLinkPanel({
  problem,
  jobCardId,
  editable,
  busy,
  run,
  api,
}: {
  problem: Problem;
  jobCardId: string;
  editable: boolean;
  busy: boolean;
  run: Run;
  api: VehicleServiceApi;
}) {
  const [open, setOpen] = useState(false);
  const [candidates, setCandidates] = useState<ReworkCandidate[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [earlier, setEarlier] = useState('');
  const [note, setNote] = useState('');
  if (!canLinkRework(problem, editable)) return null;
  if (!open)
    return (
      <div className="mt-2">
        <LinkButton
          disabled={busy}
          onClick={async () => {
            setOpen(true);
            setLoadError(null);
            try {
              setCandidates(await api.listReworkCandidates(jobCardId));
            } catch (e) {
              setLoadError(e instanceof Error ? e.message : 'Could not load earlier job cards');
              setCandidates([]);
            }
          }}
        >
          Link as rework of an earlier job…
        </LinkButton>
      </div>
    );
  const why = reworkLinkError(earlier, note);
  const when = (c: ReworkCandidate) => (c.delivered_at ? `delivered ${formatDateTime(c.delivered_at)}` : c.completed_at ? `completed ${formatDateTime(c.completed_at)}` : '');
  return (
    <div className="mt-3 flex flex-col gap-2 rounded-genie-md border border-genie-border px-3 py-2 text-sm">
      {candidates === null && <span className="text-genie-text-secondary">Loading earlier job cards…</span>}
      {loadError && <span className="text-genie-danger-fg">{loadError}</span>}
      {candidates !== null && candidates.length === 0 && !loadError && (
        <span className="text-genie-text-secondary">No earlier completed job card of this vehicle or unit has an approved problem.</span>
      )}
      {candidates !== null && candidates.length > 0 && (
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Rework of" className="min-w-[260px] flex-1">
            <select className={field} value={earlier} onChange={(e) => setEarlier(e.target.value)}>
              <option value="">Pick the earlier job</option>
              {candidates.map((c) => (
                <option key={c.problem_id} value={c.problem_id}>
                  {c.job_card_no} · {c.description}
                  {c.problem_type ? ` (${c.problem_type})` : ''}
                  {when(c) ? ` · ${when(c)}` : ''}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Why it is a rework" className="min-w-[260px] flex-1">
            <input className={field} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Same charging fault came back after the repair" />
          </Field>
          <button
            type="button"
            className="genie-btn-secondary"
            disabled={busy || why !== null}
            title={why ?? 'Counts against the earlier job and starts a problem-solving record linked to both'}
            onClick={async () => {
              if (await run(() => api.linkRework(problem.id, earlier, note.trim()))) setOpen(false);
            }}
          >
            Link rework
          </button>
          <LinkButton onClick={() => setOpen(false)}>Cancel</LinkButton>
        </div>
      )}
      {candidates !== null && candidates.length === 0 && <LinkButton onClick={() => setOpen(false)}>Close</LinkButton>}
    </div>
  );
}
