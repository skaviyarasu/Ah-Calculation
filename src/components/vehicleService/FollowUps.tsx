import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { ContactChannel, FollowUpItem, FollowUpOutcome, ServiceType, VehicleServiceAccess, VehicleServiceApi } from '../../lib/vehicleService/index.ts';
import { CHANNEL_LABEL, FOLLOW_UP_OUTCOME_LABEL, followUpStatus, sortFollowUps } from '../../lib/vehicleService/index.ts';
import JobCardDetail from './JobCardDetail.tsx';
import { ErrorBox, Field, LinkButton, errorText, field, formatDateTime } from './ui.tsx';
import { useDetailHistory } from '../../hooks/useDetailHistory.ts';

export interface FollowUpsProps {
  api: VehicleServiceApi;
  access: VehicleServiceAccess;
}

const STATUS_TEXT = { due: 'Due', retry: 'Not reached yet', upcoming: 'Upcoming' } as const;
const STATUS_TONE = {
  due: 'border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg',
  retry: 'border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg',
  upcoming: 'border-genie-border bg-genie-muted text-genie-text-secondary',
} as const;

/**
 * Follow-ups after delivery (KAN-102, TPS: check the customer is satisfied, catch problems early):
 * delivered job cards whose follow-up is due, until the customer is reached. A reached follow-up
 * records all well or a problem; a problem means opening a new job card (which may be a comeback).
 */
export default function FollowUps({ api, access }: FollowUpsProps) {
  const [items, setItems] = useState<FollowUpItem[]>([]);
  const [serviceTypes, setServiceTypes] = useState<ServiceType[]>([]);
  const [showUpcoming, setShowUpcoming] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [selected, setSelected] = useDetailHistory();
  const [draft, setDraft] = useState<{ channel: ContactChannel; reached: boolean; outcome: FollowUpOutcome; note: string }>({ channel: 'phone', reached: true, outcome: 'all_well', note: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await api.listFollowUps());
      setError(null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    api.listServiceTypes(true).then(setServiceTypes).catch(() => setServiceTypes([]));
  }, [api]);
  useEffect(() => {
    if (!selected) load();
  }, [load, selected]);

  const now = Date.now();
  const rows = useMemo(() => sortFollowUps(items, now).filter((i) => showUpcoming || followUpStatus(i, now) !== 'upcoming'), [items, showUpcoming, now]);
  const canLog = access.canManageJobCards || access.canRecordCharges;

  if (selected) return <JobCardDetail api={api} access={access} jobCardId={selected} onBack={() => setSelected(null)} />;

  const save = async (id: string) => {
    if (!draft.note.trim()) return setError('Note what the customer said.');
    setBusy(true);
    try {
      await api.logFollowUp(id, draft.channel, draft.reached, draft.reached ? draft.outcome : null, draft.note.trim());
      setOpen(null);
      setDraft({ channel: 'phone', reached: true, outcome: 'all_well', note: '' });
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <section className="genie-card">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h3 className="genie-card-title">Follow-ups</h3>
            <p className="text-xs text-genie-text-secondary">
              {items.filter((i) => followUpStatus(i, now) !== 'upcoming').length} due · {items.filter((i) => followUpStatus(i, now) === 'upcoming').length} upcoming
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={showUpcoming} onChange={(e) => setShowUpcoming(e.target.checked)} />
              Show upcoming
            </label>
            <button type="button" className="genie-btn-secondary" onClick={load} disabled={loading}>
              Refresh
            </button>
          </div>
        </div>
        <p className="text-xs text-genie-text-secondary">
          Delivered job cards (last 120 days) whose follow-up is due, by service type (Service set-up). A follow-up stays here until the customer is reached. Mention the advised work the
          customer declined. If there is a problem, open a new job card; a repeat of the same problem type is flagged as a possible comeback.
        </p>
        <ErrorBox message={error} />
      </section>

      {rows.length === 0 ? (
        <p className="text-sm text-genie-text-secondary">{loading ? 'Loading…' : 'No follow-ups due.'}</p>
      ) : (
        <div className="flex flex-col gap-3">
          {rows.map((f) => {
            const status = followUpStatus(f, now);
            const type = serviceTypes.find((t) => t.id === f.card.service_type_id);
            return (
              <section key={f.card.id} className="genie-card gap-2">
                <div className="flex flex-wrap items-center gap-3">
                  <button type="button" className="font-mono font-semibold text-genie-primary hover:underline" onClick={() => setSelected(f.card.id)}>
                    {f.card.job_card_no}
                  </button>
                  <span className={`genie-pill ${STATUS_TONE[status]}`}>{STATUS_TEXT[status]}</span>
                  <span className="text-sm text-genie-text">
                    {f.card.customer_name}
                    {f.card.customer_phone && ` · ${f.card.customer_phone}`}
                  </span>
                  <span className="text-xs text-genie-text-secondary">
                    {type?.name} · delivered {formatDateTime(f.card.delivered_at)} · due {formatDateTime(f.dueAt)}
                  </span>
                  {canLog && open !== f.card.id && (
                    <span className="ml-auto">
                      <button type="button" className="genie-btn-secondary" onClick={() => setOpen(f.card.id)}>
                        Log follow-up
                      </button>
                    </span>
                  )}
                </div>
                {f.advised.length > 0 && (
                  <p className="text-sm text-genie-text">
                    <span className="font-medium">Advised work to mention:</span> {f.advised.join('; ')}
                  </p>
                )}
                {f.attempts.length > 0 && (
                  <ul className="text-xs text-genie-text-secondary">
                    {f.attempts.map((a) => (
                      <li key={a.id}>
                        {formatDateTime(a.contacted_at)} · {CHANNEL_LABEL[a.channel]} · not reached · {a.note}
                      </li>
                    ))}
                  </ul>
                )}
                {open === f.card.id && (
                  <div className="flex flex-wrap items-end gap-3 border-t border-genie-border pt-3">
                    <Field label="How" className="basis-36">
                      <select className={field} value={draft.channel} onChange={(e) => setDraft({ ...draft, channel: e.target.value as ContactChannel })}>
                        {(Object.keys(CHANNEL_LABEL) as ContactChannel[]).map((c) => (
                          <option key={c} value={c}>
                            {CHANNEL_LABEL[c]}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Reached?" className="basis-32">
                      <select className={field} value={draft.reached ? 'yes' : 'no'} onChange={(e) => setDraft({ ...draft, reached: e.target.value === 'yes' })}>
                        <option value="yes">Yes</option>
                        <option value="no">No</option>
                      </select>
                    </Field>
                    {draft.reached && (
                      <Field label="Outcome" className="basis-40">
                        <select className={field} value={draft.outcome} onChange={(e) => setDraft({ ...draft, outcome: e.target.value as FollowUpOutcome })}>
                          {(Object.keys(FOLLOW_UP_OUTCOME_LABEL) as FollowUpOutcome[]).map((o) => (
                            <option key={o} value={o}>
                              {FOLLOW_UP_OUTCOME_LABEL[o]}
                            </option>
                          ))}
                        </select>
                      </Field>
                    )}
                    <Field label="What the customer said" className="min-w-[240px] flex-1">
                      <input className={field} value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
                    </Field>
                    <button type="button" className="genie-btn-primary" disabled={busy || !draft.note.trim()} onClick={() => save(f.card.id)}>
                      Save
                    </button>
                    <LinkButton onClick={() => setOpen(null)}>Cancel</LinkButton>
                    {draft.reached && draft.outcome === 'problem' && (
                      <p className="w-full text-xs text-genie-warning-fg">Open a new job card for the problem from Job cards; a repeat of the same problem type will be flagged as a possible comeback.</p>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
