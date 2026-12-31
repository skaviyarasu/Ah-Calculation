import React, { useCallback, useEffect, useState } from 'react';
import type { CheckResult, JobCardCheck, MyInspection, MyPendingAction, ServiceStage, VehicleServiceApi } from '../../lib/vehicleService/index.ts';
import { VISIT_KIND_LABEL, formatMinutes, hasAction, notePrompt, photoMissing, resultLabel, resultsFor, unitLabel } from '../../lib/vehicleService/index.ts';
import { ErrorBox, KindNotice, errorText, field } from './ui.tsx';
import CheckPhoto from './CheckPhoto.tsx';
import VoiceInput from '../VoiceInput.tsx';

const time = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '');

/**
 * An inspection on My work (KAN-110): one next action (start, answer the checks, finish), the
 * checklist on the phone while it runs. Time is logged on the service type's inspection stage.
 */
export function InspectionTile({
  inspection,
  stage,
  main,
  otherRunning,
  now,
  busy,
  canAct,
  api,
  act,
}: {
  inspection: MyInspection;
  stage: ServiceStage | null;
  main: boolean;
  /** Job card number of other running work, if any (one at a time). */
  otherRunning: string | null;
  now: number;
  busy: boolean;
  canAct: boolean;
  api: VehicleServiceApi;
  act: (action: () => Promise<unknown>, done?: string) => Promise<boolean>;
}) {
  const { card, running } = inspection;
  const [checks, setChecks] = useState<JobCardCheck[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    api.listChecks(card.id).then(setChecks).catch((e) => setError(errorText(e)));
  }, [api, card.id]);
  useEffect(() => {
    load();
  }, [load]);

  const vehicle = card.vehicle?.reg_no ?? card.vehicle?.chassis_no ?? (card.unit ? unitLabel(card.unit) : null);
  const answered = checks?.filter((c) => c.result !== null).length ?? 0;
  const total = checks?.length ?? 0;
  const button = main ? 'genie-btn-tap-primary' : 'genie-btn-tap-secondary';
  const answer = async (check: JobCardCheck, result: CheckResult | null, notes: string | null, photo: Blob | null = null) => {
    setError(null);
    try {
      const added = photo ? await api.uploadCheckPhoto(check, photo) : null;
      await api.answerMyCheck(check.id, result, notes, added);
      setChecks((cs) => (cs ?? []).map((c) => (c.id === check.id ? { ...c, result, notes, photo_path: result === 'not_ok' ? (added ?? c.photo_path) : null } : c)));
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    }
  };

  return (
    <section className="flex flex-col gap-3 rounded-[16px] border border-genie-border bg-genie-surface p-4" aria-label={`Inspection ${card.job_card_no}`}>
      <div className="flex flex-col gap-1 leading-[1.4]">
        <p className="text-xs font-semibold text-genie-text-secondary">
          {card.job_card_no}
          {vehicle && ` · ${vehicle}`}
          {card.vehicle?.make_model && ` · ${card.vehicle.make_model}`}
          {card.visit_kind && ` · ${VISIT_KIND_LABEL[card.visit_kind]}`}
        </p>
        <p className="text-lg font-semibold text-genie-text">Inspection</p>
        <p className="text-sm text-genie-text-secondary">
          {card.inspection_planned_start_at && `Planned ${time(card.inspection_planned_start_at)}–${time(card.inspection_planned_end_at)}`}
          {stage?.standard_minutes ? `${card.inspection_planned_start_at ? ' · ' : ''}usually ${formatMinutes(Number(stage.standard_minutes))}` : ''}
          {checks !== null && ` · ${answered} of ${total} checks done`}
        </p>
        {inspection.carriedOver && (
          <div className="pt-1">
            <span className="genie-pill border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg">From an earlier day</span>
          </div>
        )}
      </div>

      <ErrorBox message={error} />
      {!stage && (
        <KindNotice title="No inspection stage set up" next="Next: ask the admin to mark the inspection stage in Service set-up → Stages.">
          The inspection stage records how long the inspection takes.
        </KindNotice>
      )}
      {checks !== null && total === 0 && (
        <KindNotice title="No checks on this job card yet" next="Next: ask your service advisor to load the checklist.">
          The checklist comes from the service type and the problem types.
        </KindNotice>
      )}

      {canAct && stage && !running && (
        <>
          {otherRunning && <p className="text-xs text-genie-text-secondary">Finish {otherRunning} first: one job at a time.</p>}
          <button
            type="button"
            className={button}
            disabled={busy || Boolean(otherRunning) || total === 0}
            onClick={() => act(() => api.startMyInspection(card.id), `Inspection started · ${card.job_card_no}`)}
          >
            Start inspection
          </button>
        </>
      )}

      {canAct && running && checks && (
        <>
          <p className="text-sm text-genie-info-fg">
            Inspection running since {time(running.started_at)} ({formatMinutes(Math.max(0, Math.round((now - Date.parse(running.started_at)) / 60000)))})
          </p>
          <ul className="flex flex-col gap-3" aria-label="Checks">
            {checks.map((c) => (
              <CheckRow key={c.id} check={c} disabled={busy} api={api} onAnswer={answer} />
            ))}
          </ul>
          {answered < total && <p className="text-sm text-genie-text-secondary">Answer every check to finish: {total - answered} left.</p>}
          <button
            type="button"
            className={button}
            disabled={busy || answered < total}
            onClick={() => act(() => api.finishMyInspection(card.id), `Inspection finished · ${card.job_card_no} · your advisor reviews the Not OK checks`)}
          >
            Finish inspection
          </button>
        </>
      )}
    </section>
  );
}

function CheckRow({
  check,
  disabled: locked,
  api,
  onAnswer,
}: {
  check: JobCardCheck;
  disabled: boolean;
  api: VehicleServiceApi;
  onAnswer: (c: JobCardCheck, r: CheckResult | null, n: string | null, photo?: Blob | null) => Promise<boolean>;
}) {
  // Not OK needs a note before it is saved ("Type what is wrong").
  const [pendingNotOk, setPendingNotOk] = useState(false);
  const [note, setNote] = useState(check.notes ?? '');
  const [photo, setPhoto] = useState<Blob | null>(null);
  // A photo can take some seconds to send.
  const [saving, setSaving] = useState(false);
  const disabled = locked || saving;
  const showNote = pendingNotOk || check.result === 'not_ok';
  const selected = pendingNotOk ? 'not_ok' : check.result;

  return (
    <li className="flex flex-col gap-2 rounded-genie-md border border-genie-border p-3">
      <p className="text-base font-medium leading-[1.4] text-genie-text">{check.label}</p>
      {hasAction(check) && <p className="text-sm text-genie-text-secondary">If not right: {check.action_label}</p>}
      <div className={`grid ${hasAction(check) ? 'grid-cols-2' : 'grid-cols-3'} gap-2`} role="group" aria-label={`Choose the result: ${check.label}`}>
        {resultsFor(check).map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={selected === r}
            className={selected === r ? 'genie-choice-selected' : 'genie-choice'}
            disabled={disabled}
            onClick={() => {
              if (r === 'not_ok') {
                if (check.result !== 'not_ok') setPendingNotOk(true);
                return;
              }
              setPendingNotOk(false);
              setPhoto(null);
              onAnswer(check, check.result === r ? null : r, note.trim() || null);
            }}
          >
            {selected === r && <span aria-hidden>✓</span>}
            {resultLabel(check, r)}
          </button>
        ))}
      </div>
      {showNote && (
        <label className="flex flex-col gap-1">
          <span className="text-sm text-genie-text-secondary">{notePrompt(check, 'not_ok')}</span>
          <VoiceInput className={field} voiceLabel="Note" autoComplete="off" value={note} maxLength={500} disabled={disabled} onValueChange={setNote} />
        </label>
      )}
      {showNote && (check.photo_when_not_ok || check.photo_path) && (
        <CheckPhoto label={check.label} api={api} path={check.photo_path} picked={photo} required={check.photo_when_not_ok} disabled={disabled} onPick={setPhoto} />
      )}
      {showNote && (note.trim() !== (check.notes ?? '') || pendingNotOk || photo) && (
        <button
          type="button"
          className="genie-btn-tap-secondary"
          disabled={disabled || !note.trim() || photoMissing(check, photo !== null)}
          onClick={async () => {
            setSaving(true);
            if (await onAnswer(check, 'not_ok', note.trim(), photo)) {
              setPendingNotOk(false);
              setPhoto(null);
            }
            setSaving(false);
          }}
        >
          {saving ? 'Saving…' : `Save ${resultLabel(check, 'not_ok')}`}
        </button>
      )}
    </li>
  );
}

/**
 * Check actions this technician started and has not finished (KAN-125), e.g. a battery on charge.
 * They hold the job card's quality check, so they stay on My work until done, also after the inspection.
 */
export function PendingActionsTile({
  actions,
  busy,
  act,
  api,
}: {
  actions: MyPendingAction[];
  busy: boolean;
  act: (action: () => Promise<unknown>, done?: string) => Promise<boolean>;
  api: VehicleServiceApi;
}) {
  if (actions.length === 0) return null;
  return (
    <section className="flex flex-col gap-3 rounded-[16px] border border-genie-warning-border bg-genie-surface p-4" aria-label="Actions in progress">
      <p className="text-lg font-semibold text-genie-text">Actions in progress</p>
      <p className="text-sm text-genie-text-secondary">The quality check waits until these are done.</p>
      <ul className="flex flex-col gap-3">
        {actions.map((a) => (
          <PendingActionRow key={a.check.id} action={a} busy={busy} act={act} api={api} />
        ))}
      </ul>
    </section>
  );
}

function PendingActionRow({ action, busy, act, api }: { action: MyPendingAction; busy: boolean; act: (action: () => Promise<unknown>, done?: string) => Promise<boolean>; api: VehicleServiceApi }) {
  const { check, card } = action;
  const [notDone, setNotDone] = useState(false);
  const [note, setNote] = useState('');
  return (
    <li className="flex flex-col gap-2 rounded-genie-md border border-genie-border p-3">
      <p className="text-xs font-semibold text-genie-text-secondary">
        {card.job_card_no}
        {check.checked_at && ` · started ${time(check.checked_at)}`}
      </p>
      <p className="text-base font-medium leading-[1.4] text-genie-text">{check.action_label}</p>
      <p className="text-sm text-genie-text-secondary">{check.label}</p>
      {!notDone ? (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="genie-btn-tap-primary" disabled={busy} onClick={() => act(() => api.finishMyAction(check.id, true, null), `Action done · ${card.job_card_no}`)}>
            Done
          </button>
          <button type="button" className="genie-btn-tap-secondary" disabled={busy} onClick={() => setNotDone(true)}>
            Couldn&apos;t do it
          </button>
        </div>
      ) : (
        <>
          <label className="flex flex-col gap-1">
            <span className="text-sm text-genie-text-secondary">Type why it could not be done</span>
            <VoiceInput className={field} voiceLabel="Why it could not be done" autoComplete="off" value={note} maxLength={500} disabled={busy} onValueChange={setNote} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className="genie-btn-tap-secondary"
              disabled={busy || !note.trim()}
              onClick={() => act(() => api.finishMyAction(check.id, false, note.trim()), `Saved · ${card.job_card_no} · your advisor sees it as Not OK`)}
            >
              Save
            </button>
            <button type="button" className="genie-btn-tap-secondary" disabled={busy} onClick={() => setNotDone(false)}>
              Back
            </button>
          </div>
        </>
      )}
    </li>
  );
}
