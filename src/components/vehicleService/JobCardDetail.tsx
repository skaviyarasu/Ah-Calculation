import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  BranchSummary,
  JobCardView,
  WorkSection,
  CheckResult,
  ProblemTypeSpare,
  ShopCalendar,
  ContactChannel,
  Deviation,
  DeviationReason,
  PhaseLimit,
  JobCard,
  JobCardBundle,
  JobCardPhase,
  JobCardCheck,
  JobCardInput,
  Problem,
  ProblemType,
  ServiceStage,
  ServiceType,
  StageLog,
  Technician,
  Unit,
  Vehicle,
  VehicleServiceAccess,
  VehicleServiceApi,
  VisitKind,
} from '../../lib/vehicleService/index.ts';
import QuotationTab, { ApprovalPill } from './QuotationTab.tsx';
import { FlowPanel, ReadinessPanel } from './ReadinessPanels.tsx';
import { ComebackPanel, ReworkLinkPanel } from './ComebackPanels.tsx';
import { InspectionAssignPanel, SchedulePanel } from './SchedulePanels.tsx';
import type { ComebackSource } from '../../lib/vehicleService/index.ts';
import { HandoverFields, HandoverSummary, QualityCheckTab, emptyHandover, handoverError } from './QualityPanels.tsx';
import type { Vendor, WaitingReason } from '../../lib/vehicleService/index.ts';
import {
  PHASE_HINT,
  PHASE_LABEL,
  PHASES,
  reached,
  VISIT_KINDS,
  VISIT_KIND_HINT,
  VISIT_KIND_LABEL,
  canChangeVisitKind,
  canMovePhaseBack,
  canRaiseProblem,
  checkProgress,
  inspectionTabLabel,
  leaveInspectionWarning,
  checksFor,
  hasAction,
  notePrompt,
  resultLabel,
  resultsFor,
  inspectionStage,
  nextPhase,
  phaseBlocker,
  phasesOf,
  jobCardViews,
  defaultView,
  sectionsOf,
  nowAttention,
  projectCard,
  previousPhase,
  canEditCharges,
  canEditService,
  canExplainDeviations,
  DEVIATION_KIND_LABEL,
  deviationSubject,
  deviationFigures,
  phaseTimes,
  problemTimes,
  stageTimes,
  timeState,
  unexplainedCount,
  canReopen,
  chargeTotals,
  quoteVsActual,
  analysisState,
  ANALYSIS_LABEL,
  DEFAULT_GST_PCT,
  currentExpected,
  deliveryInfo,
  closeBlocker,
  canCloseWithoutDelivery,
  canRecordDelivery,
  completeBlocker,
  formatMinutes,
  formatMoney,
  logMinutes,
  spareAmount,
  summarizeDurations,
  UNIT_KIND_LABEL,
  needsSticker,
  vehicleNumber,
  CHANNEL_LABEL,
  CONTACT_TRIGGER_TEXT,
  contactPrompt,
  calendarFor,
  problemTypesFor,
  decisionAsked,
  showApproval,
} from '../../lib/vehicleService/index.ts';
import { HistoryList, StickerButton, UnitEditor, VehicleEditor } from './register.tsx';
import { SparesLimit } from './SparesLimit.tsx';
import { DeliveryBadge, JobCardForm, jobCardInputError } from './JobCards.tsx';
import { FieldVisitPanel } from './FieldVisit.tsx';
import CheckPhoto from './CheckPhoto.tsx';
import { ErrorBox, Field, KindNotice, ConfirmButton, KindNoticeButton, LinkButton, StatusPill, errorText, field, formatDateTime, fromLocalInput, toLocalInput } from './ui.tsx';
import VoiceInput from '../VoiceInput.tsx';

export interface JobCardDetailProps {
  api: VehicleServiceApi;
  access: VehicleServiceAccess;
  jobCardId: string;
  onBack: () => void;
  /** Open the unit page (sticker tag). */
  onOpenUnit?: (tag: string) => void;
}

/** KAN-240: Now, the phases, Quality & delivery, Charges, Info (see jobCardViews). */
type Tab = JobCardView;

const PROBLEM_STATUS: Record<Problem['status'], string> = { open: 'Open', fixed: 'Fixed', not_fixed: 'Not fixed' };

export default function JobCardDetail({ api, access, jobCardId, onBack, onOpenUnit }: JobCardDetailProps) {
  const [bundle, setBundle] = useState<JobCardBundle | null>(null);
  const [stages, setStages] = useState<ServiceStage[]>([]);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [problemTypes, setProblemTypes] = useState<ProblemType[]>([]);
  const [serviceTypes, setServiceTypes] = useState<ServiceType[]>([]);
  const [phaseLimits, setPhaseLimits] = useState<PhaseLimit[]>([]);
  const [reasons, setReasons] = useState<DeviationReason[]>([]);
  const [calendars, setCalendars] = useState<ShopCalendar[]>([]);
  const [typeSpares, setTypeSpares] = useState<ProblemTypeSpare[]>([]);
  const [branches, setBranches] = useState<BranchSummary[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [waitingReasons, setWaitingReasons] = useState<WaitingReason[]>([]);
  /** null = the tab that fits the phase (Inspection while inspecting, else Stages). */
  const [chosenTab, setTab] = useState<Tab | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => new Date());

  const reload = useCallback(async () => {
    try {
      setBundle(await api.getJobCard(jobCardId));
    } catch (e) {
      setError(errorText(e));
    }
  }, [api, jobCardId]);

  useEffect(() => {
    reload();
    // Inactive stages/technicians are still needed to show old entries.
    Promise.all([api.listStages(true), api.listTechnicians(true), api.listProblemTypes(true), api.listServiceTypes(true), api.listPhaseLimits(), api.listDeviationReasons(true), api.listShopCalendars()])
      .then(([s, t, pt, st, pl, dr, sc]) => {
        setCalendars(sc);
        setStages(s);
        setTechnicians(t);
        setProblemTypes(pt);
        setServiceTypes(st);
        setPhaseLimits(pl);
        setReasons(dr);
      })
      .catch((e) => setError(errorText(e)));
    // Quotation extras: standard spares and branch names (for the printed header); not fatal if unavailable.
    api.listProblemTypeSpares().then(setTypeSpares).catch(() => setTypeSpares([]));
    api.listBranches().then(setBranches).catch(() => setBranches([]));
    api.listVendors(true).then(setVendors).catch(() => setVendors([]));
    api.listWaitingReasons().then(setWaitingReasons).catch(() => setWaitingReasons([]));
  }, [api, reload]);

  // Running stages count up.
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);

  /** Runs a change, then reloads; shows the database's message on failure. */
  const run = useCallback(
    async (action: () => Promise<unknown>) => {
      setBusy(true);
      setError(null);
      try {
        await action();
        await reload();
        return true;
      } catch (e) {
        setError(errorText(e));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [reload],
  );

  if (!bundle) {
    return (
      <section className="genie-card">
        <button type="button" className="genie-btn-secondary self-start" onClick={onBack}>
          ← Job cards
        </button>
        {error ? <ErrorBox message={error} /> : <p className="text-sm text-genie-text-secondary">Loading…</p>}
      </section>
    );
  }

  const { card } = bundle;
  const calendar = calendarFor(calendars, card.branch_id);
  // Only the job card's service type's stages, problem types and technicians are offered
  // (plus technicians already on it, so their names still show in the pickers).
  const serviceType = serviceTypes.find((t) => t.id === card.service_type_id) ?? null;
  const phases = phasesOf(serviceType);
  const assigned = new Set([...bundle.problems.map((p) => p.technician_id), ...bundle.stageLogs.map((l) => l.technician_id)]);
  const typeStages = stages.filter((s) => s.service_type_id === card.service_type_id);
  const typeTechnicians = technicians.filter((t) => t.service_type_ids.includes(card.service_type_id) || assigned.has(t.id));
  // KAN-122: only the problem types for this job card's kind of unit (charger, controller, ...) or for every kind.
  const typeProblemTypes = problemTypesFor(problemTypes, card.service_type_id, card.unit?.kind);
  const unexplained = unexplainedCount(bundle.deviations);
  // KAN-238: the Now tab collects what needs someone now; an open andon call opens the job card on it.
  const openAndon = bundle.andonCalls.filter((c) => !c.resolved_at).length;
  const latestAt = (rows: string[]) => rows.reduce<string | null>((max, r) => (max === null || r > max ? r : max), null);
  const contactDue = Boolean(
    contactPrompt(card, { lastRevisionAt: latestAt(bundle.revisions.map((r) => r.revised_at)), lastAndonAt: latestAt(bundle.andonCalls.map((c) => c.raised_at)) }, bundle.contacts, now, calendar),
  );
  const flowShown = card.status === 'open' && card.phase !== 'inspection' && card.phase !== 'quotation';
  const flow = flowShown ? projectCard(card, bundle.problems, bundle.stageLogs, { now: now.getTime(), calendar, problemTypes, bufferHours: Number(serviceType?.at_risk_buffer_hours ?? 4) }).status : null;
  const attention = nowAttention({ openAndon, contactDue, unexplained, flow });
  // KAN-240: the phases are the tabs; a future phase cannot be opened, so a stale choice falls back to the default.
  const views = jobCardViews(bundle, phases);
  const openable = (id: Tab) => views.some((v) => v.id === id && v.state !== 'future');
  const tab: Tab = chosenTab && openable(chosenTab) ? chosenTab : defaultView(bundle, { openAndon, canDeliver: canRecordDelivery(card.status, access) });
  const inService = reached(card, 'in_service', phases);
  const lastPhase = card.phase === phases[phases.length - 1];
  const viewLabel = (id: Tab): string => {
    switch (id) {
      case 'now':
        return attention ? `Now · ${attention}` : 'Now';
      case 'inspection':
        return card.status === 'open' && card.phase === 'inspection' ? inspectionTabLabel(progress) : PHASE_LABEL.inspection;
      case 'quotation':
        return pendingDecisions && card.phase === 'quotation' ? `Quotation · ${pendingDecisions} waiting` : PHASE_LABEL.quotation;
      case 'quality':
        return bundle.qualityChecks.length ? `Quality · ${bundle.qualityChecks[bundle.qualityChecks.length - 1].passed ? 'passed' : 'failed'}` : 'Quality & delivery';
      case 'charges':
        return 'Charges';
      case 'info':
        return 'Info';
      default:
        return PHASE_LABEL[id as JobCardPhase];
    }
  };
  const pendingDecisions = bundle.problems.filter((p) => p.approval === 'pending').length;
  const progress = checkProgress(bundle.checks);
  const editService = canEditService(card.status, access);
  const editCharges = canEditCharges(card.status, access, card.phase);
  const stageName = (id: string | null) => stages.find((s) => s.id === id)?.name ?? '—';
  const techName = (id: string | null) => technicians.find((t) => t.id === id)?.name ?? '—';
  const problemName = (id: string | null) => {
    const i = bundle.problems.findIndex((p) => p.id === id);
    return i < 0 ? '—' : `${i + 1}. ${bundle.problems[i].description}`;
  };
  const completeWhy = completeBlocker(bundle, access);
  const closeWhy = closeBlocker(bundle, access);
  const closeUndelivered = canCloseWithoutDelivery(bundle, access);
  const lookups = { stageName, techName, problemName };

  return (
    <div className="flex flex-col gap-6">
      <section className="genie-card">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="genie-btn-secondary" onClick={onBack}>
            ← Job cards
          </button>
          <h3 className="genie-card-title">{card.job_card_no}</h3>
          {serviceType && <span className="genie-pill border-genie-border text-genie-text-secondary">{serviceType.name}</span>}
          {card.visit_kind ? (
            <span className="genie-pill border-genie-border text-genie-text-secondary">{VISIT_KIND_LABEL[card.visit_kind]}</span>
          ) : (
            serviceType?.uses_visit_kinds && <span className="genie-pill border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg">Visit kind not set</span>
          )}
          {card.picked_up_at && (
            // KAN-127: a field service not solved on site.
            <span className="genie-pill border-genie-info-border bg-genie-info-bg text-genie-info-fg">Picked up to the shop</span>
          )}
          <StatusPill status={card.status} />
          <DeliveryBadge card={card} now={now} />
          <span className="text-sm text-genie-text-secondary">
            {[card.unit && `${card.unit.tag_no}${card.unit.description ? ` (${card.unit.description})` : ''}`, card.vehicle && vehicleNumber(card.vehicle), card.vehicle?.make_model, card.customer_name]
              .filter(Boolean)
              .join(' · ')}
          </span>
          <div className="ml-auto flex flex-wrap gap-3">
            {/* KAN-240: completing needs a passed quality check, so it shows from the last phase only. */}
            {lastPhase && card.status === 'open' && access.canManageJobCards && (
              <ConfirmButton
                className={completeWhy === null ? 'genie-btn-primary' : 'genie-btn-secondary'}
                disabled={busy || completeWhy !== null}
                title={completeWhy ?? 'Service work is done; Accounts can add spares and labour'}
                question="Mark completed? Service entries become read-only."
                confirmLabel="Mark completed"
                onConfirm={() => run(() => api.completeJobCard(card.id))}
              >
                Mark completed
              </ConfirmButton>
            )}
            {card.status === 'completed' && access.canRecordCharges && (
              <ConfirmButton
                className={closeWhy === null ? 'genie-btn-primary' : 'genie-btn-secondary'}
                disabled={busy || closeWhy !== null}
                title={closeWhy ?? 'Lock the job card'}
                question="Close the job card? Nothing can be changed afterwards."
                confirmLabel="Close job card"
                onConfirm={() => run(() => api.closeJobCard(card.id))}
              >
                Close job card
              </ConfirmButton>
            )}
            {canReopen(card.status, access) && (
              <ConfirmButton
                disabled={busy}
                question={card.status === 'closed' ? 'Reopen for Accounts (back to Completed)?' : 'Reopen for the service advisor (back to Open)?'}
                confirmLabel="Reopen"
                onConfirm={() => run(() => api.reopenJobCard(card.id))}
              >
                Reopen
              </ConfirmButton>
            )}
          </div>
        </div>
        {card.unit && needsSticker(card.unit) && (
          <div className="flex flex-wrap items-center gap-3 rounded-genie-md border border-genie-warning-border bg-genie-warning-bg px-4 py-3">
            <span className="text-sm text-genie-warning-fg">
              Sticker for unit <strong>{card.unit.tag_no}</strong> is not printed yet. Print it and paste it on the unit.
            </span>
            <StickerButton unit={card.unit} api={api} primary onPrinted={() => run(async () => undefined)} />
          </div>
        )}
        {lastPhase && card.status === 'open' && access.canManageJobCards && completeWhy && <p className="text-xs text-genie-text-secondary">To complete: {completeWhy}</p>}
        {card.status === 'completed' && access.canRecordCharges && closeWhy && <p className="text-xs text-genie-text-secondary">To close: {closeWhy}</p>}
        <div className="grid grid-cols-3 gap-2 md:grid-cols-5 xl:grid-cols-9" role="tablist" aria-label="Job card">
          {views.map(({ id, state }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              disabled={state === 'future'}
              title={state === 'future' ? 'Opens when the job card gets there' : state === 'current' ? 'The phase the job card is in now' : undefined}
              onClick={() => setTab(id)}
              className={`${tab === id ? 'genie-choice-selected' : 'genie-choice'} w-full min-w-0 px-2 text-sm ${id === 'now' && attention ? 'text-genie-danger-fg' : ''} ${
                state === 'current' && tab !== id ? 'border-genie-info-border bg-genie-info-bg text-genie-info-fg' : ''
              } ${state === 'future' ? 'opacity-50' : ''}`}
            >
              {state === 'done' && <span aria-hidden="true">✓ </span>}
              {viewLabel(id)}
              {state === 'current' && <span className="sr-only"> (now)</span>}
            </button>
          ))}
        </div>
        <ErrorBox message={error} />
      </section>

      {tab === 'now' && (
        <section className="genie-card">
          <h3 className="genie-card-title">Now</h3>
          {attention === 0 && <p className="text-sm text-genie-text-secondary">Nothing needs anyone right now.</p>}
        {closeUndelivered && <CloseWithoutDelivery busy={busy} onClose={(reason) => run(() => api.closeJobCard(card.id, reason))} />}
        {unexplained > 0 && (
          <div className="flex flex-wrap items-center gap-3 rounded-genie-md border border-genie-warning-border bg-genie-warning-bg px-4 py-3">
            <span className="text-sm text-genie-warning-fg">
              {unexplained === 1 ? 'This job card went past its plan once.' : `This job card went past its plan ${unexplained} times.`} Give a reason for each
              {card.status === 'completed' ? ' before it can be closed.' : '.'}
            </span>
            <button type="button" className="genie-btn-secondary" onClick={() => setTab('info')}>
              Give reasons
            </button>
          </div>
        )}
        <AndonPanel bundle={bundle} access={access} reasons={reasons} busy={busy} run={run} api={api} problemName={problemName} now={now} />
        <CustomerContactPanel bundle={bundle} access={access} busy={busy} run={run} api={api} now={now} calendar={calendar} />
        {card.phase !== 'inspection' && card.phase !== 'quotation' && (
          <FlowPanel
            bundle={bundle}
            access={access}
            busy={busy}
            run={run}
            api={api}
            calendar={calendar}
            problemTypes={problemTypes}
            bufferHours={Number(serviceType?.at_risk_buffer_hours ?? 4)}
            reasons={waitingReasons}
            now={now}
          />
        )}
        </section>
      )}
      {(PHASES as Tab[]).includes(tab) && (() => {
        const phase = tab as JobCardPhase;
        const parts = sectionsOf(phase, phases, bundle);
        const problemParts = parts.filter((x) => x !== 'quote');
        const current = card.status === 'open' && card.phase === phase;
        return (
          <>
            {current && <PhaseBar part="guide" bundle={bundle} access={access} busy={busy} run={run} api={api} phases={phases} />}
            {parts.includes('inspect') && (
              <>
                {serviceType?.uses_visit_kinds && <VisitKindPanel card={card} serviceType={serviceType} editable={editService} busy={busy} run={run} api={api} />}
                {card.visit_kind === 'field' && (
                  <FieldVisitPanel card={card} carryItems={bundle.carryItems ?? []} signatures={bundle.signatures ?? []} canManage={editService} busy={busy} run={run} api={api} />
                )}
                <InspectionTab bundle={bundle} editable={editService} busy={busy} run={run} api={api} problemTypes={typeProblemTypes} technicians={typeTechnicians} stage={inspectionStage(stages, card.service_type_id)} calendar={calendar} />
              </>
            )}
            {parts.includes('quote') && (
              <QuotationTab
                bundle={bundle}
                access={access}
                busy={busy}
                run={run}
                api={api}
                serviceType={serviceType}
                problemTypes={typeProblemTypes}
                problemTypeSpares={typeSpares}
                branchName={branches.find((b) => b.id === card.branch_id)?.name ?? null}
                vendors={vendors}
                calendar={calendar}
              />
            )}
            {parts.includes('work') && <StagesTab part="start" bundle={bundle} editable={editService} busy={busy} run={run} api={api} stages={typeStages} technicians={typeTechnicians} now={now} lookups={lookups} />}
            {problemParts.length > 0 && (
              <ProblemsTab parts={problemParts} bundle={bundle} editable={editService} busy={busy} run={run} api={api} technicians={typeTechnicians} problemTypes={typeProblemTypes} vendors={vendors} calendar={calendar} />
            )}
            {current && <PhaseBar part="next" bundle={bundle} access={access} busy={busy} run={run} api={api} phases={phases} />}
          </>
        );
      })()}
      {tab === 'quality' && (
        <>
          <QualityCheckTab bundle={bundle} access={access} busy={busy} run={run} api={api} technicians={technicians} />
          {inService && <DeliverySection bundle={bundle} access={access} busy={busy} run={run} api={api} now={now} />}
        </>
      )}
      {tab === 'charges' && <ChargesTab bundle={bundle} editable={editCharges} busy={busy} run={run} api={api} access={access} serviceType={serviceType} />}
      {tab === 'info' && (
        <>
          {!inService && <DeliverySection bundle={bundle} access={access} busy={busy} run={run} api={api} now={now} />}
          <DetailsTab bundle={bundle} editable={editService} busy={busy} run={run} api={api} serviceType={serviceType} canEditRegister={access.canManageJobCards} onOpenUnit={onOpenUnit} />
          <StagesTab part="log" bundle={bundle} editable={editService} busy={busy} run={run} api={api} stages={typeStages} technicians={typeTechnicians} now={now} lookups={lookups} />
          <TimeTab
            bundle={bundle}
            busy={busy}
            run={run}
            api={api}
            now={now}
            stages={typeStages}
            phases={phases}
            limits={phaseLimits.filter((l) => l.service_type_id === card.service_type_id)}
            calendar={calendar}
            tolerancePct={Number(serviceType?.deviation_tolerance_pct ?? 10)}
            reasons={reasons}
            canExplain={canExplainDeviations(card.status, access)}
            lookups={lookups}
          />
        </>
      )}
    </div>
  );
}

interface TabProps {
  bundle: JobCardBundle;
  editable: boolean;
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<boolean>;
  api: VehicleServiceApi;
}

function ReadOnlyNote({ show, children }: { show: boolean; children: React.ReactNode }) {
  return show ? <p className="text-xs text-genie-text-secondary">{children}</p> : null;
}

/**
 * KAN-126: the visit kind of a vehicle service job card. The service advisor can change it while the card is in
 * Inspection: unanswered general checks follow it (answered ones stay) and the general service package is added or removed.
 */
function VisitKindPanel({
  card,
  serviceType,
  editable,
  busy,
  run,
  api,
}: {
  card: JobCardBundle['card'];
  serviceType: ServiceType;
  editable: boolean;
  busy: boolean;
  run: TabProps['run'];
  api: VehicleServiceApi;
}) {
  const [pick, setPick] = useState<VisitKind | null>(null);
  const canChange = canChangeVisitKind(card, serviceType, { canManageJobCards: editable });
  const shown = pick ?? card.visit_kind ?? null;
  const effect = (to: VisitKind) =>
    [
      'Unanswered general checks that are not for this visit are removed and its checks are added; answered checks stay.',
      to === 'general' ? 'The general service package is added as a problem.' : card.visit_kind === 'general' ? 'The general service package problem is removed.' : '',
      // KAN-127: the travel fee follows a field service.
      to === 'field' ? 'The field visit charge is added as a problem.' : card.visit_kind === 'field' ? 'The field visit charge problem is removed.' : '',
    ]
      .filter(Boolean)
      .join(' ');
  return (
    <section className="genie-card">
      <h3 className="genie-card-title">Visit kind</h3>
      {!card.visit_kind && (
        <KindNotice title="No visit kind yet" next={canChange ? 'Next: choose it below.' : undefined}>
          This job card was created before visit kinds; choosing one loads the right checklist.
        </KindNotice>
      )}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Visit kind">
        {VISIT_KINDS.map((k) => {
          const on = shown === k;
          return (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={!canChange || busy}
              className={`${on ? 'genie-choice-selected' : 'genie-choice'} w-full min-w-0 disabled:cursor-default`}
              onClick={() => setPick(k === card.visit_kind ? null : k)}
            >
              {on && <span aria-hidden="true">✓</span>}
              <span className="truncate">{VISIT_KIND_LABEL[k]}</span>
            </button>
          );
        })}
      </div>
      {shown && <p className="text-xs text-genie-text-secondary">{VISIT_KIND_HINT[shown]}</p>}
      {!canChange && <ReadOnlyNote show>The visit kind can be changed by the service advisor while the job card is in Inspection.</ReadOnlyNote>}
      {canChange && pick && (
        <div className="flex flex-wrap gap-3">
          <ConfirmButton
            className="genie-btn-secondary"
            disabled={busy}
            question={`Change to ${VISIT_KIND_LABEL[pick]}? ${effect(pick)}`}
            confirmLabel="Change visit kind"
            onConfirm={async () => {
              if (await run(() => api.setVisitKind(card.id, pick))) setPick(null);
            }}
          >
            Change to {VISIT_KIND_LABEL[pick]}
          </ConfirmButton>
          <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => setPick(null)}>
            Keep {card.visit_kind ? VISIT_KIND_LABEL[card.visit_kind] : 'as it is'}
          </button>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------------------
function DetailsTab({
  bundle,
  editable,
  busy,
  run,
  api,
  serviceType,
  canEditRegister,
  onOpenUnit,
}: TabProps & { serviceType: ServiceType | null; canEditRegister: boolean; onOpenUnit?: (tag: string) => void }) {
  const { card } = bundle;
  const initial = useMemo<JobCardInput>(
    () => ({
      customer_name: card.customer_name,
      customer_phone: card.customer_phone,
      odometer_km: card.odometer_km,
      received_at: card.received_at,
      expected_delivery_at: card.expected_delivery_at,
      notes: card.notes,
    }),
    [card],
  );
  const [value, setValue] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => setValue(initial), [initial]);
  const dirty = JSON.stringify(value) !== JSON.stringify(initial);

  return (
    <>
    {card.unit && <UnitBlock unit={card.unit} api={api} run={run} canEdit={canEditRegister} onOpen={onOpenUnit} jobCardId={card.id} />}
    {card.vehicle && <VehicleBlock vehicle={card.vehicle} api={api} run={run} canEdit={canEditRegister} jobCardId={card.id} />}
    <section className="genie-card">
      <h3 className="genie-card-title">Customer and dates</h3>
      <ReadOnlyNote show={!editable}>Read-only: only a service advisor can change details while the job card is open.</ReadOnlyNote>
      <JobCardForm value={value} onChange={setValue} serviceType={serviceType} disabled={!editable} expectedLocked={bundle.revisions.length > 0} />
      <div className="flex flex-wrap gap-6 text-xs text-genie-text-secondary">
        <span>Created {formatDateTime(card.created_at)}</span>
        {card.completed_at && <span>Completed {formatDateTime(card.completed_at)}</span>}
        {card.closed_at && <span>Closed {formatDateTime(card.closed_at)}</span>}
      </div>
      <ErrorBox message={problem} />
      {editable && (
        <div className="flex gap-3">
          <button
            type="button"
            className="genie-btn-secondary"
            disabled={busy || !dirty}
            onClick={() => {
              const why = jobCardInputError(value, serviceType);
              setProblem(why);
              if (!why) run(() => api.updateJobCard(card.id, value));
            }}
          >
            Save details
          </button>
          {dirty && (
            <button type="button" className="genie-btn-secondary" onClick={() => setValue(initial)}>
              Undo changes
            </button>
          )}
        </div>
      )}
    </section>
    </>
  );
}

type Run = TabProps['run'];

/** The unit on the job card: sticker (print after creating the card), details and its other job cards. */
function UnitBlock({ unit, api, run, canEdit, onOpen, jobCardId }: { unit: Unit; api: VehicleServiceApi; run: Run; canEdit: boolean; onOpen?: (tag: string) => void; jobCardId: string }) {
  const [edit, setEdit] = useState<Unit | null>(null);
  const [history, setHistory] = useState<JobCard[] | null>(null);
  useEffect(() => {
    api.jobCardsFor({ unitId: unit.id }).then(setHistory, () => setHistory([]));
  }, [api, unit.id]);
  const sticker = needsSticker(unit);
  return (
    <section className={`genie-card ${sticker ? 'border-genie-warning-border bg-genie-warning-bg' : ''}`}>
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="genie-card-title">Unit {unit.tag_no}</h3>
        <span className="text-sm text-genie-text-secondary">
          {[UNIT_KIND_LABEL[unit.kind], unit.description, unit.manufacturer_serial && `serial ${unit.manufacturer_serial}`].filter(Boolean).join(' · ')}
        </span>
        {onOpen && <LinkButton onClick={() => onOpen(unit.tag_no)}>Open unit</LinkButton>}
      </div>
      {sticker && <p className="text-sm text-genie-warning-fg">Print the sticker and paste it on the unit, so it can be scanned on this and later visits.</p>}
      {edit ? (
        <UnitEditor
          unit={edit}
          onChange={setEdit}
          onCancel={() => setEdit(null)}
          onSave={() =>
            run(async () => {
              await api.saveUnit({ id: edit.id, kind: edit.kind, description: edit.description, manufacturer_serial: edit.manufacturer_serial, notes: edit.notes });
              setEdit(null);
            })
          }
        />
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <StickerButton unit={unit} api={api} primary={sticker} onPrinted={() => run(async () => undefined)} />
          {canEdit && <LinkButton onClick={() => setEdit(unit)}>Edit unit</LinkButton>}
        </div>
      )}
      <h4 className="text-sm font-medium text-genie-text">Other job cards of this unit</h4>
      {history ? <HistoryList cards={history} exclude={jobCardId} /> : <p className="text-sm text-genie-text-secondary">Loading…</p>}
    </section>
  );
}

/** The vehicle on the job card: details and its other job cards. */
function VehicleBlock({ vehicle, api, run, canEdit, jobCardId }: { vehicle: Vehicle; api: VehicleServiceApi; run: Run; canEdit: boolean; jobCardId: string }) {
  const [edit, setEdit] = useState<Vehicle | null>(null);
  const [history, setHistory] = useState<JobCard[] | null>(null);
  useEffect(() => {
    api.jobCardsFor({ vehicleId: vehicle.id }).then(setHistory, () => setHistory([]));
  }, [api, vehicle.id]);
  return (
    <section className="genie-card">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="genie-card-title">Vehicle {vehicleNumber(vehicle)}</h3>
        <span className="text-sm text-genie-text-secondary">
          {[vehicle.registration_type === 'registered' ? 'Registered' : 'Not registered', vehicle.registration_type === 'registered' && vehicle.chassis_no && `chassis ${vehicle.chassis_no}`, vehicle.make_model]
            .filter(Boolean)
            .join(' · ')}
        </span>
        {canEdit && !edit && <LinkButton onClick={() => setEdit(vehicle)}>Edit vehicle</LinkButton>}
      </div>
      {edit && (
        <VehicleEditor
          api={api}
          vehicle={edit}
          onChange={setEdit}
          onCancel={() => setEdit(null)}
          onSave={() =>
            run(async () => {
              await api.saveVehicle({ id: edit.id, registration_type: edit.registration_type, reg_no: edit.reg_no, chassis_no: edit.chassis_no, make_model: edit.make_model });
              setEdit(null);
            })
          }
        />
      )}
      <h4 className="text-sm font-medium text-genie-text">Other job cards of this vehicle</h4>
      {history ? <HistoryList cards={history} exclude={jobCardId} /> : <p className="text-sm text-genie-text-secondary">Loading…</p>}
    </section>
  );
}

// ---------------------------------------------------------------------------------------
/** KAN-113: an administrator closes a job card that will never be delivered (never collected, scrapped), with a reason. */
function CloseWithoutDelivery({ busy, onClose }: { busy: boolean; onClose: (reason: string) => unknown }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  if (!open)
    return (
      <div>
        <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => setOpen(true)}>
          Close without delivery
        </button>
      </div>
    );
  return (
    <div className="flex flex-wrap items-end gap-4 rounded-genie-md border border-genie-border p-4">
      <Field label="Why will it not be delivered?" className="min-w-[260px] flex-1">
        <input className={field} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Customer did not collect; unit scrapped" />
      </Field>
      <ConfirmButton
        disabled={busy || !reason.trim()}
        title={reason.trim() ? 'Close the job card without a delivery' : 'Enter the reason.'}
        question="Close without a delivery? Nothing can be changed afterwards."
        confirmLabel="Close job card"
        onConfirm={() => onClose(reason.trim())}
      >
        Close without delivery
      </ConfirmButton>
      <button type="button" className="genie-btn-secondary" onClick={() => setOpen(false)}>
        Cancel
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------------------
function DeliverySection({ bundle, access, busy, run, api, now }: Omit<TabProps, 'editable'> & { access: VehicleServiceAccess; now: Date }) {
  const { card, revisions } = bundle;
  const info = deliveryInfo(card, now);
  const canManage = access.canManageJobCards;
  const canRevise = canManage && !card.delivered_at && card.status !== 'closed' && card.expected_delivery_at !== null;
  const canDeliver = canRecordDelivery(card.status, access);
  const [revising, setRevising] = useState(false);
  const [revisedAt, setRevisedAt] = useState('');
  const [reason, setReason] = useState('');
  const [delivering, setDelivering] = useState(false);
  const [deliveredAt, setDeliveredAt] = useState('');
  const [handover, setHandover] = useState(emptyHandover);
  const needsHandover = !card.delivered_at;

  const reviseError = !revisedAt
    ? 'Enter the revised date.'
    : Date.parse(fromLocalInput(revisedAt) ?? '') === Date.parse(currentExpected(card) ?? '')
      ? 'Same as the current date.'
      : !reason.trim()
        ? 'Enter the reason.'
        : null;
  const deliverIso = fromLocalInput(deliveredAt);
  const deliverError = !deliverIso
    ? 'Enter when it was handed over.'
    : Date.parse(deliverIso) < Date.parse(card.received_at)
      ? 'Before it was received.'
      : Date.parse(deliverIso) > Date.now() + 5 * 60000
        ? 'Cannot be in the future.'
        : null;

  const versus = (minutes: number | null) => {
    if (minutes === null) return '';
    const m = Math.round(minutes);
    if (m === 0) return 'exactly on time';
    return m > 0 ? `${formatMinutes(m)} after` : `${formatMinutes(-m)} before`;
  };

  return (
    <section className="genie-card">
      <h3 className="genie-card-title">Delivery</h3>
      <div className="flex flex-wrap gap-8 text-sm">
        <div>
          <p className="genie-label">Provisional promise (intake)</p>
          <p className="text-genie-text">{formatDateTime(card.expected_delivery_at)}</p>
        </div>
        <div>
          <p className="genie-label">Firm promise</p>
          <p className="text-genie-text">{card.firm_delivery_at ? formatDateTime(card.firm_delivery_at) : <span className="text-genie-text-secondary">Set when the quotation is confirmed</span>}</p>
        </div>
        <div>
          <p className="genie-label">Revised expected delivery</p>
          <p className="text-genie-text">
            {formatDateTime(card.revised_delivery_at)}
            {revisions.length > 1 && <span className="ml-1 text-xs text-genie-text-secondary">({revisions.length} revisions)</span>}
          </p>
        </div>
        <div>
          <p className="genie-label">Actual delivered</p>
          <p className="text-genie-text">{formatDateTime(card.delivered_at)}</p>
        </div>
      </div>
      {card.delivered_at && (
        <p className="text-xs text-genie-text-secondary">
          Delivered {versus(info.vsCurrent)} the {card.revised_delivery_at ? 'revised' : card.firm_delivery_at ? 'firm' : 'provisional'} date
          {card.revised_delivery_at && info.vsOriginal !== null ? `; ${versus(info.vsOriginal)} the ${card.firm_delivery_at ? 'firm' : 'provisional'} promise` : ''}.
        </p>
      )}
      {card.closed_without_delivery_reason && (
        <p className="text-sm text-genie-text">
          <span className="font-medium">Closed without delivery:</span> {card.closed_without_delivery_reason}
        </p>
      )}
      {!card.delivered_at && card.status === 'open' && canManage && (
        <p className="text-xs text-genie-text-secondary">The actual delivery can be recorded once the job card is marked completed.</p>
      )}

      {(canRevise || canDeliver) && !revising && !delivering && (
        <div className="flex flex-wrap gap-3">
          {canRevise && (
            <button
              type="button"
              className="genie-btn-secondary"
              disabled={busy}
              onClick={() => {
                setRevisedAt(toLocalInput(currentExpected(card)));
                setReason('');
                setRevising(true);
              }}
            >
              Revise delivery date
            </button>
          )}
          {canDeliver && (
            <button
              type="button"
              className={card.delivered_at ? 'genie-btn-secondary' : 'genie-btn-primary'}
              disabled={busy}
              onClick={() => {
                setDeliveredAt(toLocalInput(card.delivered_at ?? new Date().toISOString()));
                setDelivering(true);
              }}
            >
              {card.delivered_at ? 'Correct delivery' : 'Record delivery'}
            </button>
          )}
        </div>
      )}

      {revising && (
        <div className="flex flex-wrap items-end gap-4 rounded-genie-md border border-genie-border p-4">
          <Field label="Revised expected delivery">
            <input type="datetime-local" className={field} value={revisedAt} onChange={(e) => setRevisedAt(e.target.value)} />
          </Field>
          <Field label="Reason" className="min-w-[260px] flex-1">
            <input className={field} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Spare part awaited from supplier" />
          </Field>
          <button
            type="button"
            className="genie-btn-secondary"
            disabled={busy || reviseError !== null}
            title={reviseError ?? ''}
            onClick={async () => {
              const iso = fromLocalInput(revisedAt);
              if (iso && (await run(() => api.reviseDelivery(card.id, iso, reason.trim())))) setRevising(false);
            }}
          >
            Save revision
          </button>
          <button type="button" className="genie-btn-secondary" onClick={() => setRevising(false)}>
            Cancel
          </button>
        </div>
      )}

      {delivering && (
        <div className="flex flex-wrap items-end gap-4 rounded-genie-md border border-genie-border p-4">
          {!card.delivered_at && <HandoverFields value={handover} onChange={setHandover} disabled={busy} />}
          <Field label="Delivered at">
            <input type="datetime-local" className={field} value={deliveredAt} onChange={(e) => setDeliveredAt(e.target.value)} />
          </Field>
          <button
            type="button"
            className="genie-btn-primary"
            disabled={busy || deliverError !== null || (needsHandover && handoverError(handover) !== null)}
            title={deliverError ?? (needsHandover ? handoverError(handover) : null) ?? ''}
            onClick={async () => {
              if (!deliverIso) return;
              const ok = await run(async () => {
                if (!card.delivered_at) await api.recordHandover(card.id, { ...handover, note: handover.note.trim() || null });
                await api.recordDelivery(card.id, deliverIso);
              });
              if (ok) setDelivering(false);
            }}
          >
            Save delivery
          </button>
          {card.delivered_at && (
            <ConfirmButton
              disabled={busy}
              question="Clear the recorded delivery (not handed over yet)?"
              confirmLabel="Clear delivery"
              onConfirm={async () => {
                if (await run(() => api.recordDelivery(card.id, null))) setDelivering(false);
              }}
            >
              Clear delivery
            </ConfirmButton>
          )}
          <button type="button" className="genie-btn-secondary" onClick={() => setDelivering(false)}>
            Cancel
          </button>
          {deliverError && deliveredAt && <span className="text-xs text-genie-danger-fg">{deliverError}</span>}
        </div>
      )}

      {bundle.handover && <HandoverSummary handover={bundle.handover} />}

      {revisions.length > 0 && (
        <div className="w-full overflow-x-auto">
          <p className="mb-1 text-sm font-medium text-genie-text">Revision history</p>
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-genie-text-secondary">
                  {['Revised on', 'From', 'To', 'Reason'].map((h) => (
                    <th key={h} className="whitespace-nowrap py-1 pr-4 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {revisions.map((r) => (
                  <tr key={r.id} className="border-t border-genie-border">
                    <td className="whitespace-nowrap py-1 pr-4">{formatDateTime(r.revised_at)}</td>
                    <td className="whitespace-nowrap py-1 pr-4">{formatDateTime(r.previous_delivery_at)}</td>
                    <td className="whitespace-nowrap py-1 pr-4">{formatDateTime(r.revised_delivery_at)}</td>
                    <td className="py-1 pr-4">{r.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------------------
function TechnicianSelect({ technicians, value, onChange, disabled }: { technicians: Technician[]; value: string | null; onChange: (id: string | null) => void; disabled?: boolean }) {
  return (
    <select className={field} value={value ?? ''} disabled={disabled} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">— Not assigned —</option>
      {technicians
        .filter((t) => t.active || t.id === value)
        .map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
            {t.active ? '' : ' (inactive)'}
          </option>
        ))}
    </select>
  );
}

function ProblemTypeSelect({ types, value, onChange, disabled }: { types: ProblemType[]; value: string | null; onChange: (id: string | null) => void; disabled?: boolean }) {
  return (
    <select className={field} value={value ?? ''} disabled={disabled} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">— No type —</option>
      {types
        .filter((t) => t.active || t.id === value)
        .map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
            {t.active ? '' : ' (inactive)'}
          </option>
        ))}
    </select>
  );
}

/**
 * KAN-240: the problems as one phase needs them. inspect = record and type them; schedule = hours, technician and
 * slot; readiness = spares and outsourced work; work = diagnosis / work done and result. A phase can hold more
 * than one part when the service type skips a phase.
 */
function ProblemsTab({ parts, bundle, editable, busy, run, api, technicians, problemTypes, vendors, calendar }: TabProps & { parts: WorkSection[]; technicians: Technician[]; problemTypes: ProblemType[]; vendors: Vendor[]; calendar: ShopCalendar | null }) {
  const edit = parts.includes('inspect');
  const canAdd = edit || parts.includes('work');
  // Planning and getting ready are only for the work the customer did not decline.
  const shown = edit || parts.includes('work') ? bundle.problems : bundle.problems.filter((p) => p.approval !== 'declined');
  const declined = bundle.problems.length - shown.length;
  const title = edit ? 'Problems' : parts.includes('schedule') ? 'Plan the work' : parts.includes('readiness') ? 'Get every problem ready' : 'Work and result';
  const [description, setDescription] = useState('');
  const [technician, setTechnician] = useState<string | null>(null);
  const [typeId, setTypeId] = useState<string | null>(null);

  const add = async () => {
    if (!description.trim()) return;
    const ok = await run(() =>
      api.addProblem(bundle.card.id, {
        description: description.trim(),
        diagnosis: null,
        technician_id: technician,
        problem_type_id: typeId,
        sort_order: bundle.problems.reduce((m, p) => Math.max(m, p.sort_order), 0) + 1,
      }),
    );
    if (ok) {
      setDescription('');
      setTechnician(null);
      setTypeId(null);
    }
  };

  return (
    <section className="genie-card">
      <h3 className="genie-card-title">{title}</h3>
      <ReadOnlyNote show={!editable}>Read-only: only a service advisor can change problems while the job card is open.</ReadOnlyNote>
      {shown.length === 0 && <p className="text-sm text-genie-text-secondary">No problems recorded yet.</p>}
      {parts.includes('schedule') && (() => {
        // KAN-241: how far planning is; the last slot moves the card to Scheduled.
        const toPlan = shown.filter((p) => p.approval === 'approved' && p.status === 'open');
        const planned = toPlan.filter((p) => p.planned_start_at).length;
        return toPlan.length > 0 ? (
          <p className="text-sm text-genie-text">
            <span className="font-medium">{planned} of {toPlan.length} planned.</span>{' '}
            <span className="text-genie-text-secondary">For each problem: 1 hours, 2 parts and outside work, 3 technician and slot. {planned < toPlan.length ? 'The job card moves to Scheduled when the last one is planned.' : ''}</span>
          </p>
        ) : null;
      })()}
      {declined > 0 && <p className="text-xs text-genie-text-secondary">{declined === 1 ? '1 problem was declined by the customer and is not shown.' : `${declined} problems were declined by the customer and are not shown.`}</p>}
      <div className="flex flex-col gap-4">
        {shown.map((p) => (
          <ProblemRow key={p.id} parts={parts} index={bundle.problems.indexOf(p)} problem={p} editable={editable} busy={busy} run={run} api={api} technicians={technicians} problemTypes={problemTypes} vendors={vendors} source={bundle.comebackSources.find((c) => c.problem_id === p.comeback_of_problem_id) ?? null} card={bundle.card} stageLogs={bundle.stageLogs} calendar={calendar} decisionAsked={decisionAsked(bundle)} />
        ))}
      </div>
      {editable && canAdd && (
        <div className="flex flex-wrap items-end gap-4 border-t border-genie-border pt-4">
          <Field label={edit ? 'New problem (customer complaint)' : 'Problem found during the work'} className="min-w-[280px] flex-1">
            <VoiceInput className={field} voiceLabel="New problem" autoComplete="off" value={description} onValueChange={setDescription} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder="e.g. Battery drains overnight" />
          </Field>
          <Field label="Problem type">
            <ProblemTypeSelect types={problemTypes} value={typeId} onChange={setTypeId} />
          </Field>
          <button type="button" className="genie-btn-secondary" disabled={busy || !description.trim()} onClick={add}>
            Add problem
          </button>
        </div>
      )}
    </section>
  );
}

function ProblemRow({
  index,
  problem,
  editable,
  busy,
  run,
  api,
  technicians,
  problemTypes,
  vendors,
  source,
  card,
  stageLogs,
  calendar,
  decisionAsked: asked,
  parts,
}: Omit<TabProps, 'bundle'> & {
  decisionAsked: boolean;
  parts: WorkSection[];
  index: number;
  problem: Problem;
  technicians: Technician[];
  problemTypes: ProblemType[];
  vendors: Vendor[];
  source: ComebackSource | null;
  card: JobCard;
  stageLogs: StageLog[];
  calendar: ShopCalendar | null;
}) {
  const [description, setDescription] = useState(problem.description);
  const [diagnosis, setDiagnosis] = useState(problem.diagnosis ?? '');
  const [estimate, setEstimate] = useState(problem.estimated_hours === null ? '' : String(problem.estimated_hours));
  useEffect(() => {
    setDescription(problem.description);
    setDiagnosis(problem.diagnosis ?? '');
    setEstimate(problem.estimated_hours === null ? '' : String(problem.estimated_hours));
  }, [problem]);
  const saveEstimate = () => {
    const hours = estimate.trim() === '' ? null : Number(estimate);
    if (hours !== null && !(hours > 0)) {
      setEstimate(problem.estimated_hours === null ? '' : String(problem.estimated_hours));
      return;
    }
    if (hours !== (problem.estimated_hours === null ? null : Number(problem.estimated_hours))) run(() => api.updateProblem(problem.id, { estimated_hours: hours }));
  };
  const dirty = description !== problem.description || diagnosis !== (problem.diagnosis ?? '');
  const edit = parts.includes('inspect');
  const plan = parts.includes('schedule');
  const ready = parts.includes('readiness');
  const work = parts.includes('work');
  const typeName = problemTypes.find((t) => t.id === problem.problem_type_id)?.name;

  return (
    <div className="rounded-genie-md border border-genie-border p-4">
      <div className="flex flex-wrap items-end gap-4">
        <span className="pb-2 text-sm font-medium text-genie-text">
          {index + 1}.{problem.source === 'inspection' && <span className="ml-2 genie-pill border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg">Found in inspection</span>}
          {/* KAN-124: no "Awaiting decision" before the customer was asked (quotation issued). */}
          {problem.approval !== 'approved' && (problem.approval !== 'pending' || asked) && (
            <span className="ml-2">
              <ApprovalPill approval={problem.approval} />
            </span>
          )}
          {/* KAN-124: a problem without a type holds the card in inspection and blocks the quotation. */}
          {!problem.problem_type_id && card.status === 'open' && (
            <span className="ml-2 genie-pill border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg">Needs a problem type</span>
          )}
        </span>
        {edit ? (
          <Field label="Problem" className="min-w-[240px] flex-1">
            <VoiceInput className={field} voiceLabel="Problem" autoComplete="off" value={description} disabled={!editable} onValueChange={setDescription} />
          </Field>
        ) : (
          <span className="min-w-[200px] flex-1 pb-2 text-sm text-genie-text">
            {problem.description}
            {typeName && <span className="text-genie-text-secondary"> · {typeName}</span>}
          </span>
        )}
        {(edit || work) && (
          <Field label="Diagnosis / work done" className="min-w-[240px] flex-1">
            <VoiceInput className={field} voiceLabel="Diagnosis / work done" autoComplete="off" value={diagnosis} disabled={!editable} onValueChange={setDiagnosis} />
          </Field>
        )}
        {edit && <Field label="Problem type" className="basis-52">
          <ProblemTypeSelect
            types={problemTypes}
            value={problem.problem_type_id}
            disabled={!editable || busy}
            onChange={(id) => run(() => api.updateProblem(problem.id, { problem_type_id: id }))}
          />
        </Field>}
        {plan && <Field label="1. Hours (required)" className="basis-36">
          <input
            className={field}
            type="number"
            min={0}
            step={0.25}
            value={estimate}
            disabled={!editable || busy}
            placeholder="Enter"
            title="Planned hours for this problem (pre-filled from the problem type's standard hours); the slot length, the delivery date and the deviations follow from it"
            onChange={(e) => setEstimate(e.target.value)}
            onBlur={saveEstimate}
          />
        </Field>}
        {work && <Field label="Result" className="basis-36">
          <select className={field} value={problem.status} disabled={!editable || busy} onChange={(e) => run(() => api.updateProblem(problem.id, { status: e.target.value as Problem['status'] }))}>
            {Object.entries(PROBLEM_STATUS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>}
      </div>
      {editable && (edit || work) && (
        <div className="mt-3 text-sm">
          <LinkButton disabled={busy || !dirty || !description.trim()} onClick={() => run(() => api.updateProblem(problem.id, { description: description.trim(), diagnosis: diagnosis.trim() || null }))}>
            Save
          </LinkButton>
          {edit && (
            <ConfirmButton link danger disabled={busy} question="Delete this problem? Its stage logs stay, without a problem." confirmLabel="Delete" onConfirm={() => run(() => api.deleteProblem(problem.id))}>
              Delete
            </ConfirmButton>
          )}
        </div>
      )}
      {edit && (
        <>
          <AnalysisPanel problem={problem} editable={editable} busy={busy} run={run} api={api} technicians={technicians} />
          <ComebackPanel problem={problem} source={source} editable={editable} busy={busy} run={run} api={api} />
          <ReworkLinkPanel problem={problem} jobCardId={card.id} editable={editable} busy={busy} run={run} api={api} />
        </>
      )}
      {(ready || plan) && problem.approval === 'approved' && problem.status === 'open' && (
        <ReadinessPanel
          stage={plan ? 'plan' : 'follow'}
          problem={problem}
          editable={editable}
          busy={busy}
          run={run}
          api={api}
          vendors={vendors}
          problemType={problemTypes.find((t) => t.id === problem.problem_type_id) ?? null}
        />
      )}
      {plan && problem.approval === 'approved' && problem.status === 'open' && <p className="mt-3 text-sm font-medium text-genie-text">3. Technician and slot</p>}
      {plan && <SchedulePanel problem={problem} card={card} stageLogs={stageLogs} technicians={technicians} calendar={calendar} editable={editable} busy={busy} run={run} api={api} />}
    </div>
  );
}

// ---------------------------------------------------------------------------------------
interface Lookups {
  stageName: (id: string | null) => string;
  techName: (id: string | null) => string;
  problemName: (id: string | null) => string;
}

function StagesTab({
  bundle,
  editable,
  busy,
  run,
  api,
  stages,
  technicians,
  now,
  lookups,
  part,
}: TabProps & { stages: ServiceStage[]; technicians: Technician[]; now: Date; lookups: Lookups; part: 'start' | 'log' }) {
  const activeStages = stages.filter((s) => s.active);
  const nextStage = useMemo(() => {
    const last = bundle.stageLogs[bundle.stageLogs.length - 1];
    const i = last ? activeStages.findIndex((s) => s.id === last.stage_id) : -1;
    return activeStages[Math.min(i + 1, activeStages.length - 1)]?.id ?? '';
  }, [bundle.stageLogs, activeStages]);
  const [stageId, setStageId] = useState('');
  const [technician, setTechnician] = useState<string | null>(null);
  const [problemId, setProblemId] = useState<string | null>(null);
  const [stopOthers, setStopOthers] = useState(true);
  const [editing, setEditing] = useState<string | null>(null);
  useEffect(() => setStageId(nextStage), [nextStage]);

  const summary = summarizeDurations(bundle.stageLogs, now);
  const running = summary.running;

  const start = () =>
    run(async () => {
      if (stopOthers) {
        const end = new Date().toISOString();
        for (const l of running) await api.updateStageLog(l.id, { ended_at: end });
      }
      await api.startStage(bundle.card.id, { stage_id: stageId, technician_id: technician, problem_id: problemId, notes: null });
    });

  const breakdown = (title: string, rows: typeof summary.byStage, name: (id: string | null) => string) => (
    <div className="min-w-[220px] flex-1">
      <p className="mb-1 text-sm font-medium text-genie-text">{title}</p>
      {rows.length === 0 ? (
        <p className="text-sm text-genie-text-secondary">—</p>
      ) : (
        <div className="w-full overflow-x-auto">
          <table className="w-full text-sm">
            <tbody>
              {rows.map((r) => (
                <tr key={String(r.key)} className="border-t border-genie-border">
                  <td className="py-1 pr-4">
                    {r.key === null ? <span className="text-genie-text-secondary">Not set</span> : name(r.key)}
                    {r.running && <span className="ml-2 text-xs text-genie-info-fg">running</span>}
                  </td>
                  <td className="py-1 text-right tabular-nums">{formatMinutes(r.minutes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  // KAN-240: Start a stage sits in In service; time taken and the stage log are on Info.
  return (
    <>
      {part === 'start' && editable && (
        <section className="genie-card">
          <h3 className="genie-card-title">Start a stage</h3>
          {running.length > 0 && (
            <p className="text-sm text-genie-text">
              Running: {running.map((l) => `${lookups.stageName(l.stage_id)} (${lookups.techName(l.technician_id)}, ${formatMinutes(logMinutes(l, now))})`).join('; ')}
            </p>
          )}
          <div className="flex flex-wrap items-end gap-4">
            <Field label="Stage" className="basis-52">
              <select className={field} value={stageId} onChange={(e) => setStageId(e.target.value)}>
                {activeStages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Technician" className="basis-52">
              <TechnicianSelect technicians={technicians} value={technician} onChange={setTechnician} />
            </Field>
            <Field label="Problem (optional)" className="basis-64">
              <select className={field} value={problemId ?? ''} onChange={(e) => setProblemId(e.target.value || null)}>
                <option value="">— Whole job card —</option>
                {bundle.problems.filter((p) => p.approval !== 'declined').map((p) => (
                  <option key={p.id} value={p.id}>
                    {lookups.problemName(p.id)}
                  </option>
                ))}
              </select>
            </Field>
            <button type="button" className="genie-btn-secondary" disabled={busy || !stageId} onClick={start}>
              Start
            </button>
          </div>
          {running.length > 0 && (
            <label className="flex items-center gap-2 text-sm text-genie-text-secondary">
              <input type="checkbox" checked={stopOthers} onChange={(e) => setStopOthers(e.target.checked)} />
              Stop the running stage{running.length > 1 ? 's' : ''} now (untick when two technicians work at the same time)
            </label>
          )}
        </section>
      )}

      {part === 'log' && (
      <>
      <section className="genie-card">
        <div className="flex flex-wrap items-baseline gap-3">
          <h3 className="genie-card-title">Time taken</h3>
          <span className="text-sm text-genie-text-secondary">Total {formatMinutes(summary.total)}</span>
        </div>
        <div className="flex flex-wrap gap-8">
          {breakdown('Per stage', summary.byStage, lookups.stageName)}
          {breakdown('Per technician', summary.byTechnician, lookups.techName)}
          {breakdown('Per problem', summary.byProblem, lookups.problemName)}
        </div>
      </section>

      <section className="genie-card">
        <h3 className="genie-card-title">Stage log</h3>
        <ReadOnlyNote show={!editable}>Read-only: only a service advisor can change stages while the job card is open.</ReadOnlyNote>
        {bundle.stageLogs.length === 0 ? (
          <p className="text-sm text-genie-text-secondary">No stages logged yet.</p>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-sm leading-[1.4]">
              <thead>
                <tr className="text-genie-text-secondary">
                  {['Stage', 'Technician', 'Problem', 'Started', 'Ended', 'Time', ''].map((h) => (
                    <th key={h} className="whitespace-nowrap py-2 pr-4 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {bundle.stageLogs.map((l) =>
                  editing === l.id ? (
                    <StageLogEditor
                      key={l.id}
                      log={l}
                      bundle={bundle}
                      stages={stages}
                      technicians={technicians}
                      lookups={lookups}
                      busy={busy}
                      onCancel={() => setEditing(null)}
                      onSave={async (changes) => (await run(() => api.updateStageLog(l.id, changes))) && setEditing(null)}
                    />
                  ) : (
                    <tr key={l.id} className="border-t border-genie-border text-genie-text">
                      <td className="py-2 pr-4 font-medium">{lookups.stageName(l.stage_id)}</td>
                      <td className="py-2 pr-4">{lookups.techName(l.technician_id)}</td>
                      <td className="max-w-[240px] truncate py-2 pr-4" title={lookups.problemName(l.problem_id)}>
                        {lookups.problemName(l.problem_id)}
                      </td>
                      <td className="whitespace-nowrap py-2 pr-4">{formatDateTime(l.started_at)}</td>
                      <td className="whitespace-nowrap py-2 pr-4">{l.ended_at ? formatDateTime(l.ended_at) : <span className="text-genie-info-fg">running</span>}</td>
                      <td className="whitespace-nowrap py-2 pr-4 tabular-nums">{formatMinutes(logMinutes(l, now))}</td>
                      <td className="whitespace-nowrap py-2">
                        {editable && (
                          <>
                            {!l.ended_at && (
                              <LinkButton disabled={busy} onClick={() => run(() => api.updateStageLog(l.id, { ended_at: new Date().toISOString() }))}>
                                Stop
                              </LinkButton>
                            )}
                            <LinkButton disabled={busy} onClick={() => setEditing(l.id)}>
                              Edit
                            </LinkButton>
                            <ConfirmButton link danger disabled={busy} question="Delete this stage entry?" confirmLabel="Delete" onConfirm={() => run(() => api.deleteStageLog(l.id))}>
                              Delete
                            </ConfirmButton>
                          </>
                        )}
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
      </>
      )}
    </>
  );
}

function StageLogEditor({
  log,
  bundle,
  stages,
  technicians,
  lookups,
  busy,
  onCancel,
  onSave,
}: {
  log: StageLog;
  bundle: JobCardBundle;
  stages: ServiceStage[];
  technicians: Technician[];
  lookups: Lookups;
  busy: boolean;
  onCancel: () => void;
  onSave: (changes: Partial<StageLog>) => void;
}) {
  const [v, setV] = useState({ stage_id: log.stage_id, technician_id: log.technician_id, problem_id: log.problem_id, started: toLocalInput(log.started_at), ended: toLocalInput(log.ended_at) });
  const startIso = fromLocalInput(v.started);
  const endIso = fromLocalInput(v.ended);
  const invalid = !startIso ? 'Enter the start time.' : endIso && endIso < startIso ? 'The end is before the start.' : null;
  return (
    <tr className="border-t border-genie-border bg-genie-muted">
      <td className="py-2 pr-2">
        <select className={field} value={v.stage_id} onChange={(e) => setV({ ...v, stage_id: e.target.value })}>
          {stages
            .filter((s) => s.active || s.id === log.stage_id)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
        </select>
      </td>
      <td className="py-2 pr-2">
        <TechnicianSelect technicians={technicians} value={v.technician_id} onChange={(id) => setV({ ...v, technician_id: id })} />
      </td>
      <td className="py-2 pr-2">
        <select className={field} value={v.problem_id ?? ''} onChange={(e) => setV({ ...v, problem_id: e.target.value || null })}>
          <option value="">— Whole job card —</option>
          {bundle.problems.map((p) => (
            <option key={p.id} value={p.id}>
              {lookups.problemName(p.id)}
            </option>
          ))}
        </select>
      </td>
      <td className="py-2 pr-2">
        <input type="datetime-local" className={field} value={v.started} onChange={(e) => setV({ ...v, started: e.target.value })} />
      </td>
      <td className="py-2 pr-2">
        <input type="datetime-local" className={field} value={v.ended} onChange={(e) => setV({ ...v, ended: e.target.value })} />
      </td>
      <td className="py-2 pr-2 text-xs text-genie-danger-fg">{invalid}</td>
      <td className="whitespace-nowrap py-2">
        <LinkButton
          disabled={busy || invalid !== null}
          onClick={() => onSave({ stage_id: v.stage_id, technician_id: v.technician_id, problem_id: v.problem_id, started_at: startIso ?? log.started_at, ended_at: endIso })}
        >
          Save
        </LinkButton>
        <LinkButton onClick={onCancel}>Cancel</LinkButton>
      </td>
    </tr>
  );
}

// ---------------------------------------------------------------------------------------
function ChargesTab({ bundle, editable, busy, run, api, access, serviceType }: TabProps & { access: VehicleServiceAccess; serviceType: ServiceType | null }) {
  const totals = chargeTotals(bundle.spares, bundle.labour);
  const tolerance = Number(serviceType?.deviation_tolerance_pct ?? 0);
  const qva = quoteVsActual(bundle, tolerance);
  const quotedRows = qva.rows.filter((r) => r.quoted !== null);
  const { card } = bundle;

  const note =
    card.status === 'open'
      ? card.phase === 'inspection' || card.phase === 'quotation'
        ? 'Charges are recorded once the customer has approved the work and the quotation is confirmed.'
        : editable
          ? 'Record spares and labour as the work is done. Accounts check them and close the job card after it is completed.'
          : 'Read-only: the service advisor or Accounts record spares and labour.'
      : card.status === 'closed'
        ? 'The job card is closed; charges are read-only.'
        : !access.canRecordCharges
          ? 'Read-only: Accounts check spares and labour.'
          : null;

  return (
    <>
      <section className="genie-card">
        <div className="flex flex-wrap items-baseline gap-6">
          <h3 className="genie-card-title">Charges</h3>
          <span className="text-sm text-genie-text-secondary">
            Spares <span className="font-medium text-genie-text">{formatMoney(totals.spares)}</span>
          </span>
          <span className="text-sm text-genie-text-secondary">
            Labour <span className="font-medium text-genie-text">{formatMoney(totals.labour)}</span>
          </span>
          <span className="text-sm text-genie-text-secondary">
            GST <span className="font-medium text-genie-text">{formatMoney(totals.gst)}</span>
          </span>
          <span className="text-sm text-genie-text-secondary">
            Total <span className="text-base font-semibold text-genie-text">{formatMoney(totals.grandTotal)}</span>
          </span>
        </div>
        {note && <p className="text-xs text-genie-text-secondary">{note}</p>}
      </section>
      {serviceType?.spares_at_repair && (
        <SparesLimit card={card} spares={bundle.spares} editable={access.canManageJobCards} busy={busy} run={run} api={api} />
      )}
      {quotedRows.length > 0 && (
        <section className="genie-card">
          <h3 className="genie-card-title">Quote vs actual</h3>
          <p className="text-xs text-genie-text-secondary">
            Incl. GST, per approved problem against the quotation it was approved on. Over the quote by more than {tolerance}% is a deviation that needs a reason before closing.
          </p>
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-genie-text-secondary">
                  {['Problem', 'Quoted', 'Actual', 'Difference'].map((h, i) => (
                    <th key={h} className={`py-1 pr-4 font-medium ${i > 0 ? 'text-right' : ''}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {quotedRows.map((r) => {
                  const i = bundle.problems.findIndex((p) => p.id === r.problemId);
                  return (
                    <tr key={r.problemId} className="border-t border-genie-border">
                      <td className="py-1 pr-4">
                        {i + 1}. {bundle.problems[i]?.description}
                      </td>
                      <td className="py-1 pr-4 text-right tabular-nums">{formatMoney(r.quoted ?? 0)}</td>
                      <td className="py-1 pr-4 text-right tabular-nums">{formatMoney(r.actual)}</td>
                      <td className={`py-1 pr-4 text-right tabular-nums ${r.over ? 'font-medium text-genie-danger-fg' : ''}`}>
                        {(r.difference ?? 0) > 0 ? '+' : ''}
                        {formatMoney(r.difference ?? 0)}
                        {r.over ? ' · over quote' : ''}
                      </td>
                    </tr>
                  );
                })}
                <tr className="border-t border-genie-border font-semibold">
                  <td className="py-1 pr-4">Total</td>
                  <td className="py-1 pr-4 text-right tabular-nums">{formatMoney(quotedRows.reduce((a, r) => a + (r.quoted ?? 0), 0))}</td>
                  <td className="py-1 pr-4 text-right tabular-nums">{formatMoney(quotedRows.reduce((a, r) => a + r.actual, 0))}</td>
                  <td className="py-1 pr-4 text-right tabular-nums">{formatMoney(quotedRows.reduce((a, r) => a + (r.difference ?? 0), 0))}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}
      {bundle.problems.length === 0 && (
        <section className="genie-card">
          <p className="text-sm text-genie-text-secondary">No problems on this job card.</p>
        </section>
      )}
      {bundle.problems.map((p, i) => (
        <ProblemCharges
          key={p.id}
          index={i}
          problem={p}
          bundle={bundle}
          editable={editable && p.approval === 'approved'}
          busy={busy}
          run={run}
          api={api}
          charges={totals.byProblem.get(p.id) ?? null}
          labourGst={Number(serviceType?.labour_gst_pct ?? DEFAULT_GST_PCT)}
        />
      ))}
    </>
  );
}

function ProblemCharges({
  index,
  problem,
  bundle,
  editable,
  busy,
  run,
  api,
  charges,
  labourGst,
}: TabProps & { index: number; problem: Problem; charges: { total: number; gst: number; grandTotal: number } | null; labourGst: number }) {
  const spares = bundle.spares.filter((s) => s.problem_id === problem.id);
  const labour = bundle.labour.filter((l) => l.problem_id === problem.id);
  const [spareText, setSpareText] = useState('');
  const [partNo, setPartNo] = useState('');
  const [qty, setQty] = useState('1');
  const [price, setPrice] = useState('');
  const [spareGst, setSpareGst] = useState(String(DEFAULT_GST_PCT));
  const [labourText, setLabourText] = useState('');
  const [hours, setHours] = useState('');
  const [amount, setAmount] = useState('');
  const [lGst, setLGst] = useState(String(labourGst));
  const qtyNum = Number(qty);
  const gstOk = (v: string) => v !== '' && Number(v) >= 0 && Number(v) <= 100;
  const spareInvalid = !spareText.trim()
    ? 'Describe the spare.'
    : !(Number.isInteger(qtyNum) && qtyNum > 0)
      ? 'Quantity must be a whole number, at least 1.'
      : !(price !== '' && Number(price) >= 0)
        ? 'Enter the unit price.'
        : !gstOk(spareGst)
          ? 'GST must be 0–100 %.'
          : null;
  const labourInvalid = !labourText.trim()
    ? 'Describe the labour.'
    : !(amount !== '' && Number(amount) >= 0)
      ? 'Enter the amount.'
      : hours !== '' && !(Number(hours) >= 0)
        ? 'Enter valid hours.'
        : !gstOk(lGst)
          ? 'GST must be 0–100 %.'
          : null;
  // Lines of the quotation this problem was approved on (copied as a start for the actual charges).
  const quotation = bundle.quotations.find((q) => q.id === problem.approval_quotation_id);
  const quotedLines = quotation ? quotation.lines.filter((l) => l.problem_id === problem.id) : [];

  const addSpare = async () => {
    if (spareInvalid) return;
    const ok = await run(() =>
      api.addSpare(problem.id, { description: spareText.trim(), part_no: partNo.trim() || null, quantity: qtyNum, unit_price: Number(price), gst_pct: Number(spareGst) }),
    );
    if (ok) {
      setSpareText('');
      setPartNo('');
      setQty('1');
      setPrice('');
    }
  };
  const addLabour = async () => {
    if (labourInvalid) return;
    const ok = await run(() =>
      api.addLabour(bundle.card.id, problem.id, { description: labourText.trim(), hours: hours === '' ? null : Number(hours), amount: Number(amount), gst_pct: Number(lGst) }),
    );
    if (ok) {
      setLabourText('');
      setHours('');
      setAmount('');
    }
  };
  const copyQuote = () =>
    run(async () => {
      for (const l of quotedLines) {
        if (l.kind === 'spare') {
          await api.addSpare(problem.id, { description: l.description, part_no: l.part_no, quantity: Math.max(1, Math.ceil(Number(l.quantity))), unit_price: Number(l.unit_price), gst_pct: Number(l.gst_pct) });
        } else {
          await api.addLabour(bundle.card.id, problem.id, { description: l.description, hours: Number(l.quantity), amount: Number(l.amount), gst_pct: Number(l.gst_pct) });
        }
      }
    });

  return (
    <section className="genie-card">
      <div className="flex flex-wrap items-baseline gap-3">
        <h3 className="genie-card-title">
          {index + 1}. {problem.description}
        </h3>
        {problem.approval !== 'approved' && showApproval(problem, bundle) && <ApprovalPill approval={problem.approval} />}
        <span className="ml-auto text-sm text-genie-text-secondary">
          Subtotal <span className="font-medium text-genie-text">{formatMoney(charges?.total ?? 0)}</span> + GST {formatMoney(charges?.gst ?? 0)} ={' '}
          <span className="font-medium text-genie-text">{formatMoney(charges?.grandTotal ?? 0)}</span>
        </span>
      </div>
      {problem.diagnosis && <p className="text-sm text-genie-text-secondary">{problem.diagnosis}</p>}
      {editable && spares.length === 0 && labour.length === 0 && quotedLines.length > 0 && (
        <div>
          <button type="button" className="genie-btn-secondary" disabled={busy} title="Copy the quoted spares and labour as a start; change them to what was actually used" onClick={copyQuote}>
            Copy from quote ({quotedLines.length} lines)
          </button>
        </div>
      )}

      <p className="text-sm font-medium text-genie-text">Spares</p>
      {spares.length === 0 ? (
        <p className="text-sm text-genie-text-secondary">No spares.</p>
      ) : (
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-genie-text-secondary">
                <th className="py-1 pr-4 font-medium">Spare</th>
                <th className="py-1 pr-4 text-right font-medium">Qty</th>
                <th className="py-1 pr-4 text-right font-medium">Unit price</th>
                <th className="py-1 pr-4 text-right font-medium">Amount</th>
                <th className="py-1 pr-4 text-right font-medium">GST</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {spares.map((s) => (
                <tr key={s.id} className="border-t border-genie-border">
                  <td className="py-1 pr-4">
                    {s.description}
                    {s.part_no && <span className="ml-2 text-xs text-genie-text-secondary">{s.part_no}</span>}
                    {s.price_list_id && <span className="ml-2 text-xs text-genie-text-secondary">· fitted by the technician</span>}
                  </td>
                  <td className="py-1 pr-4 text-right tabular-nums">{s.quantity}</td>
                  <td className="py-1 pr-4 text-right tabular-nums">{formatMoney(Number(s.unit_price))}</td>
                  <td className="py-1 pr-4 text-right tabular-nums">{formatMoney(spareAmount(s))}</td>
                  <td className="py-1 pr-4 text-right tabular-nums">{Number(s.gst_pct ?? 0)}%</td>
                  <td className="py-1 text-right">
                    {editable && (
                      <ConfirmButton
                        link
                        danger
                        disabled={busy}
                        question={s.inventory_transaction_id ? 'Remove this spare? Its stock is put back.' : 'Remove this spare?'}
                        confirmLabel="Remove"
                        onConfirm={() => run(() => api.removeSpare(s.id))}
                      >
                        Remove
                      </ConfirmButton>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editable && (
        <div className="flex flex-wrap items-end gap-4">
          <Field label="Spare" className="min-w-[220px] flex-1">
            <input className={field} value={spareText} onChange={(e) => setSpareText(e.target.value)} placeholder="e.g. Brake pad set" />
          </Field>
          <Field label="Part no." className="basis-36">
            <input className={field} value={partNo} onChange={(e) => setPartNo(e.target.value)} placeholder="Optional" />
          </Field>
          <Field label="Qty" className="basis-24">
            <input className={field} type="number" min={1} step={1} value={qty} onChange={(e) => setQty(e.target.value)} />
          </Field>
          <Field label="Unit price" className="basis-32">
            <input className={field} type="number" min={0} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} />
          </Field>
          <Field label="GST %" className="basis-24">
            <input className={field} type="number" min={0} max={100} step={0.5} value={spareGst} onChange={(e) => setSpareGst(e.target.value)} />
          </Field>
          <button type="button" className="genie-btn-secondary" disabled={busy || spareInvalid !== null} title={spareInvalid ?? ''} onClick={addSpare}>
            Add spare
          </button>
        </div>
      )}

      <p className="text-sm font-medium text-genie-text">Labour</p>
      {labour.length === 0 ? (
        <p className="text-sm text-genie-text-secondary">No labour.</p>
      ) : (
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-genie-text-secondary">
                <th className="py-1 pr-4 font-medium">Work</th>
                <th className="py-1 pr-4 text-right font-medium">Hours</th>
                <th className="py-1 pr-4 text-right font-medium">Amount</th>
                <th className="py-1 pr-4 text-right font-medium">GST</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {labour.map((l) => (
                <tr key={l.id} className="border-t border-genie-border">
                  <td className="py-1 pr-4">{l.description}</td>
                  <td className="py-1 pr-4 text-right tabular-nums">{l.hours ?? '—'}</td>
                  <td className="py-1 pr-4 text-right tabular-nums">{formatMoney(Number(l.amount))}</td>
                  <td className="py-1 pr-4 text-right tabular-nums">{Number(l.gst_pct ?? 0)}%</td>
                  <td className="py-1 text-right">
                    {editable && (
                      <ConfirmButton link danger disabled={busy} question="Delete this labour line?" confirmLabel="Delete" onConfirm={() => run(() => api.deleteLabour(l.id))}>
                        Delete
                      </ConfirmButton>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editable && (
        <div className="flex flex-wrap items-end gap-4">
          <Field label="Labour" className="min-w-[280px] flex-1">
            <input className={field} value={labourText} onChange={(e) => setLabourText(e.target.value)} placeholder="e.g. Battery pack rewiring" />
          </Field>
          <Field label="Hours" className="basis-24">
            <input className={field} type="number" min={0} step="0.25" value={hours} onChange={(e) => setHours(e.target.value)} />
          </Field>
          <Field label="Amount" className="basis-32">
            <input className={field} type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
          <Field label="GST %" className="basis-24">
            <input className={field} type="number" min={0} max={100} step={0.5} value={lGst} onChange={(e) => setLGst(e.target.value)} />
          </Field>
          <button type="button" className="genie-btn-secondary" disabled={busy || labourInvalid !== null} title={labourInvalid ?? ''} onClick={addLabour}>
            Add labour
          </button>
        </div>
      )}
    </section>
  );
}

/** Triage before quoting (KAN-103): does the problem need an analysis, its budget, start and finish. */
function AnalysisPanel({
  problem,
  editable,
  busy,
  run,
  api,
  technicians,
}: Omit<TabProps, 'bundle'> & { problem: Problem; technicians: Technician[] }) {
  const state = analysisState(problem);
  const [technician, setTechnician] = useState<string | null>(problem.technician_id);
  const [findings, setFindings] = useState('');
  const [budget, setBudget] = useState(problem.analysis_hours === null ? '' : String(problem.analysis_hours));
  useEffect(() => setBudget(problem.analysis_hours === null ? '' : String(problem.analysis_hours)), [problem.analysis_hours]);
  const started = problem.analysis_started_at !== null;
  const techName = technicians.find((t) => t.id === problem.analysis_technician_id)?.name ?? '—';
  const saveBudget = () => {
    const h = budget.trim() === '' ? null : Number(budget);
    if (h !== null && !(h > 0)) return setBudget(problem.analysis_hours === null ? '' : String(problem.analysis_hours));
    if (h !== (problem.analysis_hours === null ? null : Number(problem.analysis_hours))) run(() => api.updateProblem(problem.id, { analysis_hours: h }));
  };
  if (!problem.needs_analysis && !editable) return null;
  return (
    <div className="mt-3 flex flex-wrap items-end gap-4 border-t border-genie-border pt-3 text-sm">
      <label className="flex items-center gap-2 pb-2">
        <input
          type="checkbox"
          checked={problem.needs_analysis}
          disabled={!editable || busy || started}
          onChange={(e) => run(() => api.updateProblem(problem.id, { needs_analysis: e.target.checked }))}
        />
        Needs analysis before quoting
      </label>
      {problem.needs_analysis && (
        <>
          <Field label="Analysis budget (h)" className="basis-36">
            <input
              className={field}
              type="number"
              min={0}
              step={0.25}
              value={budget}
              placeholder="None"
              disabled={!editable || busy || started}
              title="Shop working hours; more than this (plus the tolerance) is a deviation"
              onChange={(e) => setBudget(e.target.value)}
              onBlur={saveBudget}
            />
          </Field>
          <span className={`genie-pill pb-0 ${state === 'done' ? 'border-genie-success-border bg-genie-success-bg text-genie-success-fg' : state === 'running' ? 'border-genie-info-border bg-genie-info-bg text-genie-info-fg' : 'border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg'}`}>
            {ANALYSIS_LABEL[state]}
          </span>
          {state === 'to_start' && editable && (
            <>
              <Field label="Technician" className="basis-48">
                <TechnicianSelect technicians={technicians} value={technician} onChange={setTechnician} />
              </Field>
              <button type="button" className="genie-btn-secondary" disabled={busy || !technician} title={technician ? 'Start the analysis now' : 'Choose a technician'} onClick={() => technician && run(() => api.startAnalysis(problem.id, technician))}>
                Start analysis
              </button>
            </>
          )}
          {state === 'running' && (
            <>
              <span className="pb-2 text-genie-text-secondary">
                {techName} · since {formatDateTime(problem.analysis_started_at)}
              </span>
              {editable && (
                <>
                  <Field label="Findings" className="min-w-[16rem] flex-1">
                    <input className={field} value={findings} onChange={(e) => setFindings(e.target.value)} placeholder="What was found and what needs doing" />
                  </Field>
                  <button
                    type="button"
                    className="genie-btn-secondary"
                    disabled={busy || !findings.trim()}
                    title={findings.trim() ? 'Finish the analysis; the problem can then be quoted' : 'Record the findings'}
                    onClick={() => run(() => api.finishAnalysis(problem.id, findings)).then((ok) => ok && setFindings(''))}
                  >
                    Finish analysis
                  </button>
                </>
              )}
            </>
          )}
          {state === 'done' && (
            <span className="min-w-[16rem] flex-1 pb-2 text-genie-text">
              <span className="text-genie-text-secondary">
                {techName} · {formatDateTime(problem.analysis_started_at)} – {formatDateTime(problem.analysis_done_at)}:{' '}
              </span>
              {problem.findings}
            </span>
          )}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------
/** The phases of an open job card, with the step to the next one (and back, for admins). */
/**
 * The current phase's guidance and its move on. KAN-240: part 'guide' (what to do, and why Next is greyed) opens the
 * phase tab; part 'next' (Move back / Next) closes it.
 */
function PhaseBar({ part, bundle, access, busy, run, api, phases }: Omit<TabProps, 'editable'> & { part: 'guide' | 'next'; access: VehicleServiceAccess; phases: JobCardPhase[] }) {
  const { card } = bundle;
  const next = nextPhase(card.phase, phases);
  const back = previousPhase(card.phase, phases);
  const why = phaseBlocker(bundle, access, phases);
  const [leaveWarning, setLeaveWarning] = useState<string | null>(null);
  // The Next button is shown but greyed out (the quotation phase ends on the Quotation tab instead).
  const blockedNext = access.canManageJobCards && card.status === 'open' && next !== null && card.phase !== 'quotation' && why !== null;
  const moveNext =() => next && run(() => api.setPhase(card.id, next)).then(() => setLeaveWarning(null));
  if (part === 'guide') {
    return (
      <section className="genie-card" aria-label="What to do now">
        <h3 className="genie-card-title">What to do in {PHASE_LABEL[card.phase]}</h3>
        <p className="text-sm text-genie-text">{PHASE_HINT[card.phase]}</p>
        {/* KAN-124: the reason the Next button is greyed out, where it can't be missed. */}
        {blockedNext && next && why && (
          <KindNotice title={`Not ready for ${PHASE_LABEL[next]} yet`} next={card.phase === 'inspection' ? 'Fix it below; the Next button turns on when nothing is left.' : undefined}>
            {why}
          </KindNotice>
        )}
        {access.canManageJobCards && next && why && !blockedNext && <p className="text-xs text-genie-text-secondary">To move on: {why}</p>}
      </section>
    );
  }
  const showBack = canMovePhaseBack(bundle, access, phases) && back;
  const showNext = access.canManageJobCards && next && card.phase !== 'quotation';
  if (!showBack && !showNext) return null;
  return (
    <section className="genie-card" aria-label="Move on">
      <div className="flex flex-wrap items-center gap-3">
        {showBack && (
          <ConfirmButton disabled={busy} question={`Move back to ${PHASE_LABEL[back]}?`} confirmLabel="Move back" onConfirm={() => run(() => api.setPhase(card.id, back))}>
            ← {PHASE_LABEL[back]}
          </ConfirmButton>
        )}
        {showNext && (
          <button
            type="button"
            className="genie-btn-primary ml-auto"
            disabled={busy || why !== null}
            title={why ?? `Move to ${PHASE_LABEL[next]}`}
            onClick={() => {
              // KAN-104: warn (not block) when the inspection was skipped or left half done.
              const warning = card.phase === 'inspection' ? leaveInspectionWarning(checkProgress(bundle.checks)) : null;
              if (warning) setLeaveWarning(warning);
              else moveNext();
            }}
          >
            Next: {PHASE_LABEL[next]} →
          </button>
        )}
      </div>
      {leaveWarning && next && (
        <KindNotice
          title="Inspection not finished"
          next="Next: answer the checks above, or move on if they are not needed for this vehicle."
          actions={
            <>
              <KindNoticeButton onClick={moveNext} disabled={busy}>
                Move to {PHASE_LABEL[next]} anyway
              </KindNoticeButton>
              <KindNoticeButton onClick={() => setLeaveWarning(null)} disabled={busy}>
                Stay
              </KindNoticeButton>
            </>
          }
        >
          {leaveWarning}
        </KindNotice>
      )}
    </section>
  );
}

/** Checklist of each problem (from its type) and the general checklist. */
function InspectionTab({
  bundle,
  editable,
  busy,
  run,
  api,
  problemTypes,
  technicians,
  stage,
  calendar,
}: TabProps & { problemTypes: ProblemType[]; technicians: Technician[]; stage: ServiceStage | null; calendar: ShopCalendar | null }) {
  const who = (id: string | null | undefined) => (id ? (technicians.find((t) => t.id === id)?.name ?? null) : null);
  const general = checksFor(bundle.checks, null);
  /** the last load found no check for this job card */
  const [noneFound, setNoneFound] = useState(false);
  const unitKind = bundle.card.unit?.kind ?? null;
  const typeName = (id: string | null) => problemTypes.find((t) => t.id === id)?.name;
  const problemLabel = (id: string | null) => {
    const i = bundle.problems.findIndex((p) => p.id === id);
    return i < 0 ? null : `${i + 1}. ${bundle.problems[i].description}`;
  };
  const progress = checkProgress(bundle.checks);

  return (
    <div className="flex flex-col gap-6">
      <section className="genie-card" aria-label="Who inspects">
        <h3 className="genie-card-title">Who inspects</h3>
        <InspectionAssignPanel card={bundle.card} stage={stage} technicians={technicians} calendar={calendar} editable={editable} busy={busy} run={run} api={api} />
      </section>
      {bundle.checks.length === 0 && (
        <KindNotice
          title="No inspection checks on this job card yet"
          next="Next: load the General checklist below, or pick a problem type for each problem below. If none are set up, ask the Process Owner to add them in Service set-up."
        >
          Checks come from the service type’s General checklist (every job card gets it) and from each problem type’s checklist (a problem gets it when you pick its
          type), both set up in Service set-up.
        </KindNotice>
      )}
      <section className="genie-card">
        <h3 className="genie-card-title">Problem checklists</h3>
        <p className="text-xs text-genie-text-secondary">
          {progress.answered} of {progress.total} checks answered{progress.notOk ? ` · ${progress.notOk} Not OK` : ''}. Pick a problem type for each problem below to get its checklist.
        </p>
        <ReadOnlyNote show={!editable}>Read-only: only a service advisor can answer checks while the job card is open.</ReadOnlyNote>
        {bundle.problems.length === 0 && <p className="text-sm text-genie-text-secondary">No problems recorded yet.</p>}
        {bundle.problems.map((p, i) => {
          const checks = checksFor(bundle.checks, p.id);
          return (
            <div key={p.id} className="rounded-genie-md border border-genie-border p-4">
              <p className="text-sm font-medium text-genie-text">
                {i + 1}. {p.description}
                <span className="ml-2 font-normal text-genie-text-secondary">{typeName(p.problem_type_id) ?? 'no problem type'}</span>
              </p>
              {checks.length === 0 ? (
                <p className="mt-1 text-xs text-genie-text-secondary">{p.problem_type_id ? 'This problem type has no checklist.' : 'No checklist: pick a problem type for this problem.'}</p>
              ) : (
                <CheckList checks={checks} editable={editable} busy={busy} run={run} api={api} who={who} />
              )}
            </div>
          );
        })}
      </section>

      <section className="genie-card">
        <h3 className="genie-card-title">General checklist</h3>
        <p className="text-xs text-genie-text-secondary">Checks every job card of this service type gets, to find problems the customer did not mention. Raise a Not OK check as a problem to quote and fix it. A check with an action (→) is put right on the spot, at no charge; a started action (e.g. charging) holds the quality check until it is done.</p>
        {general.length === 0 ? (
          <div className="flex flex-wrap items-center gap-3 text-sm text-genie-text-secondary">
            No general checks on this job card.
            {editable && (
              <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => run(async () => setNoneFound((await api.addGeneralChecklist(bundle.card.id, bundle.card.service_type_id, bundle.card.visit_kind, unitKind)) === 0))}>
                Load the general checklist
              </button>
            )}
            {noneFound && (
              <KindNotice
                title={`No general checks are set up for this ${unitKind ? UNIT_KIND_LABEL[unitKind].toLowerCase() : 'job card'}.`}
                next="Next: add them in Service set-up → General checklist of this service type, then load again."
              >
                {unitKind ? 'Also check that the job card has the right service type.' : 'Nothing was added.'}
              </KindNotice>
            )}
          </div>
        ) : (
          <CheckList
            checks={general}
            who={who}
            editable={editable}
            busy={busy}
            run={run}
            api={api}
            extra={(c) =>
              c.raised_problem_id ? (
                <span className="text-xs text-genie-text-secondary">→ Problem {problemLabel(c.raised_problem_id) ?? '(deleted)'}</span>
              ) : editable && canRaiseProblem(c) ? (
                <LinkButton disabled={busy} onClick={() => run(() => api.raiseProblemFromCheck(c.id))}>
                  Raise as problem
                </LinkButton>
              ) : null
            }
          />
        )}
      </section>
    </div>
  );
}

const RESULT_CLASS: Record<CheckResult, string> = {
  ok: 'border-genie-success-border bg-genie-success-bg text-genie-success-fg',
  not_ok: 'border-[rgba(211,47,47,0.4)] bg-[#fdecec] text-genie-danger-fg',
  na: 'border-genie-border bg-genie-muted text-genie-text',
  action_pending: 'border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg',
  action_done: 'border-genie-success-border bg-genie-success-bg text-genie-success-fg',
};

function CheckList({
  checks,
  editable,
  busy,
  run,
  api,
  extra,
  who,
}: Omit<TabProps, 'bundle'> & { checks: JobCardCheck[]; extra?: (check: JobCardCheck) => React.ReactNode; who?: (technicianId: string | null | undefined) => string | null }) {
  // One check per row on a laptop; stacked on phone and tablet (NFR-APP-008, KAN-107).
  return (
    <ul className="mt-2 text-sm">
      {checks.map((c) => (
        <CheckRow key={c.id} check={c} editable={editable} busy={busy} run={run} api={api} extra={extra?.(c)} by={who?.(c.technician_id) ?? null} />
      ))}
    </ul>
  );
}

function CheckRow({ check, editable, busy, run, api, extra, by }: Omit<TabProps, 'bundle'> & { check: JobCardCheck; extra?: React.ReactNode; by?: string | null }) {
  const [notes, setNotes] = useState(check.notes ?? '');
  useEffect(() => setNotes(check.notes ?? ''), [check.notes]);
  const saveNotes = () => {
    const value = notes.trim() || null;
    if (value !== (check.notes ?? null)) run(() => api.answerCheck(check.id, { notes: value }));
  };
  return (
    <li className="flex flex-col gap-2 border-t border-genie-border py-3 lg:grid lg:grid-cols-[minmax(160px,1fr)_220px_minmax(200px,2fr)_minmax(0,200px)] lg:items-center lg:gap-4 lg:py-2">
      <span className="text-genie-text">
        {check.label}
        {hasAction(check) && <span className="block text-xs text-genie-text-secondary">→ {check.action_label}</span>}
        {by && check.result && <span className="block text-xs text-genie-text-secondary">Checked by {by}</span>}
      </span>
      <div className="flex flex-wrap gap-2" role="group" aria-label={`Result: ${check.label}`}>
        {resultsFor(check).map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={check.result === r}
            disabled={!editable || busy}
            onClick={() => run(() => api.answerCheck(check.id, { result: check.result === r ? null : r }))}
            className={`genie-pill justify-center ${check.result === r ? RESULT_CLASS[r] : 'border-genie-border text-genie-text-secondary'} disabled:cursor-default`}
          >
            {resultLabel(check, r)}
          </button>
        ))}
      </div>
      <label className="flex flex-col gap-1">
        <span className="text-xs text-genie-text-secondary">{notePrompt(check, check.result)}</span>
        <input
          className={field}
          value={notes}
          disabled={!editable}
          onChange={(e) => setNotes(e.target.value)}
          onBlur={saveNotes}
          onKeyDown={(e) => e.key === 'Enter' && saveNotes()}
        />
      </label>
      <div className={extra ? '' : 'hidden lg:block'}>{extra}</div>
      {check.result === 'not_ok' && (check.photo_path || (check.photo_when_not_ok && editable)) && (
        <div className="lg:col-span-4 lg:max-w-md">
          <CheckPhoto
            label={check.label}
            api={api}
            path={check.photo_path}
            picked={null}
            required={check.photo_when_not_ok}
            disabled={busy}
            onPick={editable ? (photo) => run(async () => api.answerCheck(check.id, { photo_path: await api.uploadCheckPhoto(check, photo) })) : undefined}
          />
        </div>
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------------------
const STATE_STYLE: Record<ReturnType<typeof timeState>, { label: string; className: string }> = {
  no_target: { label: 'No target', className: 'text-genie-text-secondary' },
  on_plan: { label: 'On plan', className: 'text-genie-success-fg' },
  in_tolerance: { label: 'Within tolerance', className: 'text-genie-warning-fg' },
  over: { label: 'Over', className: 'font-medium text-genie-danger-fg' },
};

function PlanCells({ planned, actual, running, tolerancePct }: { planned: number | null; actual: number; running: boolean; tolerancePct: number }) {
  const state = timeState(planned, actual, tolerancePct);
  const diff = planned === null ? null : actual - planned;
  return (
    <>
      <td className="py-1 pr-4 text-right tabular-nums">{planned === null ? '—' : formatMinutes(planned)}</td>
      <td className="py-1 pr-4 text-right tabular-nums">
        {formatMinutes(actual)}
        {running && <span className="ml-1 text-xs text-genie-info-fg">running</span>}
      </td>
      <td className="py-1 pr-4 text-right tabular-nums">{diff === null ? '—' : `${diff > 0 ? '+' : diff < 0 ? '−' : ''}${formatMinutes(Math.abs(diff))}`}</td>
      <td className={`py-1 ${STATE_STYLE[state].className}`}>{STATE_STYLE[state].label}</td>
    </>
  );
}

function PlanTable({ title, note, head, rows }: { title: string; note?: string; head: string; rows: React.ReactNode[] }) {
  return (
    <section className="genie-card">
      <h3 className="genie-card-title">{title}</h3>
      {note && <p className="text-xs text-genie-text-secondary">{note}</p>}
      {rows.length === 0 ? (
        <p className="text-sm text-genie-text-secondary">Nothing yet.</p>
      ) : (
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-genie-text-secondary">
                <th className="py-1 pr-4 font-medium">{head}</th>
                <th className="py-1 pr-4 text-right font-medium">Planned</th>
                <th className="py-1 pr-4 text-right font-medium">Actual</th>
                <th className="py-1 pr-4 text-right font-medium">Difference</th>
                <th className="py-1 font-medium" />
              </tr>
            </thead>
            <tbody>{rows}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Planned against actual per stage, problem and phase, and the deviations with their reasons. */
function TimeTab({
  bundle,
  busy,
  run,
  api,
  now,
  stages,
  phases,
  limits,
  tolerancePct,
  reasons,
  canExplain,
  lookups,
  calendar,
}: Omit<TabProps, 'editable'> & {
  now: Date;
  stages: ServiceStage[];
  phases: JobCardPhase[];
  limits: PhaseLimit[];
  calendar: ShopCalendar | null;
  tolerancePct: number;
  reasons: DeviationReason[];
  canExplain: boolean;
  lookups: Lookups;
}) {
  const stageRows = stageTimes(bundle.stageLogs, stages, now);
  const problemRows = problemTimes(bundle.stageLogs, bundle.problems, now);
  const phaseRows = phaseTimes(bundle.phaseLog, limits, phases, now, calendar);
  const delivery = deliveryInfo(bundle.card, now);
  const unexplainedFirst = [...bundle.deviations].sort((a, b) => Number(a.reason_id !== null) - Number(b.reason_id !== null) || a.detected_at.localeCompare(b.detected_at));
  const tol = `Tolerance ${tolerancePct} %.`;

  return (
    <>
      <section className="genie-card">
        <h3 className="genie-card-title">Deviations</h3>
        <p className="text-xs text-genie-text-secondary">
          Recorded automatically when a finished stage, a problem or a phase runs over its target by more than the tolerance, or the delivery is later than promised.
          {canExplain ? ' Each needs a reason; the job card cannot be closed until every deviation has one.' : ''}
        </p>
        {unexplainedFirst.length === 0 ? (
          <p className="text-sm text-genie-text-secondary">No deviations.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {unexplainedFirst.map((d) => (
              <DeviationItem key={d.id} deviation={d} reasons={reasons} canExplain={canExplain} busy={busy} run={run} api={api} lookups={lookups} />
            ))}
          </div>
        )}
      </section>

      <PlanTable
        title="Stages"
        note={`Time per stage and problem against the stage's standard time (Service set-up). ${tol}`}
        head="Stage"
        rows={stageRows.map((r) => (
          <tr key={`${r.stageId}|${r.problemId ?? ''}`} className="border-t border-genie-border">
            <td className="py-1 pr-4">
              {lookups.stageName(r.stageId)}
              {r.problemId && <span className="ml-2 text-xs text-genie-text-secondary">{lookups.problemName(r.problemId)}</span>}
            </td>
            <PlanCells planned={r.plannedMinutes} actual={r.actualMinutes} running={r.running} tolerancePct={tolerancePct} />
          </tr>
        ))}
      />
      <PlanTable
        title="Problems"
        note={`Time logged on each problem (stage logs that name it) against its hours (set in Planning). ${tol}`}
        head="Problem"
        rows={problemRows.map((r) => (
          <tr key={r.problemId} className="border-t border-genie-border">
            <td className="py-1 pr-4">{lookups.problemName(r.problemId)}</td>
            <PlanCells planned={r.plannedMinutes} actual={r.actualMinutes} running={r.running} tolerancePct={tolerancePct} />
          </tr>
        ))}
      />
      <PlanTable
        title="Phases"
        note={`${calendar ? 'Shop working time' : 'Clock time'} in each phase (all visits) against the phase limit (Service set-up). ${tol}`}
        head="Phase"
        rows={phaseRows.map((r) => (
          <tr key={r.phase} className="border-t border-genie-border">
            <td className="py-1 pr-4">
              {PHASE_LABEL[r.phase]}
              {r.visits > 1 && <span className="ml-2 text-xs text-genie-text-secondary">{r.visits} visits</span>}
            </td>
            <PlanCells planned={r.plannedMinutes} actual={r.actualMinutes} running={r.running} tolerancePct={tolerancePct} />
          </tr>
        ))}
      />
      <section className="genie-card">
        <h3 className="genie-card-title">Delivery</h3>
        <p className="text-sm text-genie-text">
          {delivery.expected === null
            ? 'No delivery date promised.'
            : `${bundle.card.delivered_at ? 'Delivered' : 'Promised for'} ${formatDateTime(bundle.card.delivered_at ?? delivery.expected)}`}
          {delivery.vsCurrent !== null && delivery.vsCurrent > 0 && (
            <span className="ml-2 font-medium text-genie-danger-fg">
              {formatMinutes(delivery.vsCurrent)} {bundle.card.delivered_at ? 'late' : 'overdue'}
            </span>
          )}
        </p>
      </section>
    </>
  );
}

function DeviationItem({
  deviation: d,
  reasons,
  canExplain,
  busy,
  run,
  api,
  lookups,
}: Omit<TabProps, 'bundle' | 'editable'> & { deviation: Deviation; reasons: DeviationReason[]; canExplain: boolean; lookups: Lookups }) {
  const [editing, setEditing] = useState(d.reason_id === null);
  const [reasonId, setReasonId] = useState(d.reason_id ?? '');
  const [note, setNote] = useState(d.note ?? '');
  useEffect(() => {
    setEditing(d.reason_id === null);
    setReasonId(d.reason_id ?? '');
    setNote(d.note ?? '');
  }, [d]);
  const reasonName = reasons.find((r) => r.id === d.reason_id)?.name ?? '—';
  const offered = reasons.filter((r) => r.active || r.id === d.reason_id);
  const invalid = !reasonId ? 'Pick a reason.' : !note.trim() ? 'Add a note.' : null;

  return (
    <div className={`rounded-genie-md border p-3 ${d.reason_id === null ? 'border-genie-warning-border bg-genie-warning-bg' : 'border-genie-border'}`}>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
        <span className="genie-pill border-genie-border text-genie-text-secondary">{DEVIATION_KIND_LABEL[d.kind]}</span>
        <span className="font-medium text-genie-text">
          {deviationSubject(d, (id) => lookups.stageName(id), (id) => lookups.problemName(id))}
        </span>
        <span className="text-genie-text-secondary">
          {d.kind === 'quote' ? 'quoted' : 'planned'} {deviationFigures(d, formatMinutes).planned} · actual {deviationFigures(d, formatMinutes).actual} ·{' '}
          <span className="font-medium text-genie-danger-fg">+{deviationFigures(d, formatMinutes).over}</span>
        </span>
        <span className="ml-auto text-xs text-genie-text-secondary">found {formatDateTime(d.detected_at)}</span>
      </div>
      {!editing && d.reason_id !== null && (
        <p className="mt-2 text-sm text-genie-text">
          <span className="font-medium">{reasonName}:</span> {d.note}
          {canExplain && (
            <LinkButton disabled={busy} onClick={() => setEditing(true)}>
              Change
            </LinkButton>
          )}
        </p>
      )}
      {editing && !canExplain && <p className="mt-2 text-sm text-genie-warning-fg">No reason yet.</p>}
      {editing && canExplain && (
        <div className="mt-2 flex flex-wrap items-end gap-3">
          <Field label="Reason" className="basis-56">
            <select className={field} value={reasonId} onChange={(e) => setReasonId(e.target.value)}>
              <option value="">— Pick a reason —</option>
              {offered.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="What happened" className="min-w-[240px] flex-1">
            <input className={field} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Waited two days for the controller from the supplier" />
          </Field>
          <button type="button" className="genie-btn-secondary" disabled={busy || invalid !== null} title={invalid ?? ''} onClick={() => run(() => api.explainDeviation(d.id, reasonId, note.trim()))}>
            Save reason
          </button>
          {d.reason_id !== null && <LinkButton onClick={() => setEditing(false)}>Cancel</LinkButton>}
        </div>
      )}
    </div>
  );
}

/**
 * Andon calls on the job card (KAN-96): anyone who can see the card pulls the cord with a reason;
 * the card stays red on the andon board until the service advisor or Accounts resolve the call.
 */
function AndonPanel({
  bundle,
  access,
  reasons,
  busy,
  run,
  api,
  problemName,
  now,
}: {
  bundle: JobCardBundle;
  access: VehicleServiceAccess;
  reasons: DeviationReason[];
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<boolean>;
  api: VehicleServiceApi;
  problemName: (id: string | null) => string;
  now: Date;
}) {
  const [raising, setRaising] = useState(false);
  const [reasonId, setReasonId] = useState('');
  const [problemId, setProblemId] = useState('');
  const [note, setNote] = useState('');
  const [resolving, setResolving] = useState<string | null>(null);
  const [resolution, setResolution] = useState('');
  const { card } = bundle;
  const open = bundle.andonCalls.filter((c) => !c.resolved_at);
  const resolved = bundle.andonCalls.filter((c) => c.resolved_at);
  const canRespond = access.canManageJobCards || access.canRecordCharges;
  const canRaise = card.status !== 'closed';
  const reasonName = (id: string) => reasons.find((r) => r.id === id)?.name ?? '—';
  const ago = (iso: string) => formatMinutes(Math.max(0, (now.getTime() - Date.parse(iso)) / 60000));
  const activeReasons = reasons.filter((r) => r.active);

  if (!open.length && !raising && !resolved.length && !canRaise) return null;

  return (
    <div className="flex flex-col gap-2">
      {open.map((c) => (
        <div key={c.id} className="flex flex-col gap-2 rounded-genie-md border border-genie-danger bg-red-50 px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-semibold text-genie-danger-fg">🔔 Andon: {reasonName(c.reason_id)}</span>
            {c.problem_id && <span className="text-sm text-genie-text">{problemName(c.problem_id)}</span>}
            <span className="text-xs text-genie-text-secondary">
              raised {ago(c.raised_at)} ago{c.acknowledged_at ? ` · acknowledged after ${formatMinutes((Date.parse(c.acknowledged_at) - Date.parse(c.raised_at)) / 60000)}` : ' · waiting for a response'}
            </span>
            {canRespond && (
              <div className="ml-auto flex gap-2">
                {!c.acknowledged_at && (
                  <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => run(() => api.acknowledgeAndon(c.id))}>
                    Acknowledge
                  </button>
                )}
                {resolving !== c.id && (
                  <button
                    type="button"
                    className="genie-btn-secondary"
                    disabled={busy}
                    onClick={() => {
                      setResolving(c.id);
                      setResolution('');
                    }}
                  >
                    Resolve
                  </button>
                )}
              </div>
            )}
          </div>
          {c.note && <p className="text-sm text-genie-text">{c.note}</p>}
          {resolving === c.id && (
            <div className="flex flex-wrap items-end gap-3">
              <Field label="How was it resolved?" className="min-w-64 flex-1">
                <input className={field} value={resolution} onChange={(e) => setResolution(e.target.value)} autoFocus />
              </Field>
              <button
                type="button"
                className="genie-btn-secondary"
                disabled={busy || !resolution.trim()}
                onClick={async () => {
                  if (await run(() => api.resolveAndon(c.id, resolution.trim()))) setResolving(null);
                }}
              >
                Save
              </button>
              <button type="button" className="genie-btn-secondary" onClick={() => setResolving(null)}>
                Cancel
              </button>
            </div>
          )}
        </div>
      ))}

      {raising ? (
        <div className="flex flex-wrap items-end gap-3 rounded-genie-md border border-genie-border bg-genie-muted px-4 py-3">
          <Field label="Reason" className="basis-56">
            <select className={field} value={reasonId} onChange={(e) => setReasonId(e.target.value)}>
              <option value="">Pick…</option>
              {activeReasons.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </Field>
          {bundle.problems.length > 0 && (
            <Field label="Problem (optional)" className="basis-56">
              <select className={field} value={problemId} onChange={(e) => setProblemId(e.target.value)}>
                <option value="">Whole job card</option>
                {bundle.problems.map((p) => (
                  <option key={p.id} value={p.id}>
                    {problemName(p.id)}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="What help is needed?" className="min-w-64 flex-1">
            <input className={field} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <button
            type="button"
            className="genie-btn-secondary"
            disabled={busy || !reasonId}
            onClick={async () => {
              if (await run(() => api.raiseAndon(card.id, problemId || null, reasonId, note.trim() || null))) {
                setRaising(false);
                setReasonId('');
                setProblemId('');
                setNote('');
              }
            }}
          >
            Raise andon
          </button>
          <button type="button" className="genie-btn-secondary" onClick={() => setRaising(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3 text-xs text-genie-text-secondary">
          {canRaise && (
            <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => setRaising(true)} title="Ask for help: the job card shows red on the andon board until resolved">
              🔔 Pull andon
            </button>
          )}
          {resolved.length > 0 && (
            <details>
              <summary className="cursor-pointer">
                {resolved.length} resolved andon call{resolved.length === 1 ? '' : 's'}
              </summary>
              <ul className="mt-1 flex flex-col gap-1">
                {resolved.map((c) => (
                  <li key={c.id}>
                    <span className="font-medium text-genie-text">{reasonName(c.reason_id)}</span>
                    {c.note && ` – ${c.note}`} · resolved in {formatMinutes((Date.parse(c.resolved_at as string) - Date.parse(c.raised_at)) / 60000)}: {c.resolution}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Tell the customer when the plan slips (KAN-99): a prompt after a promise change, when the
 * delivery is due soon or overdue, or after an andon call; and the log of contacts.
 */
function CustomerContactPanel({
  bundle,
  access,
  busy,
  run,
  api,
  now,
  calendar,
}: {
  bundle: JobCardBundle;
  access: VehicleServiceAccess;
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<boolean>;
  api: VehicleServiceApi;
  now: Date;
  calendar: ShopCalendar | null;
}) {
  const [open, setOpen] = useState(false);
  const [channel, setChannel] = useState<ContactChannel>('phone');
  const [reached, setReached] = useState(true);
  const [note, setNote] = useState('');
  const { card } = bundle;
  const canLog = (access.canManageJobCards || access.canRecordCharges) && card.status !== 'closed';
  const latest = (rows: string[]) => rows.reduce<string | null>((max, r) => (max === null || r > max ? r : max), null);
  const prompt = contactPrompt(
    card,
    { lastRevisionAt: latest(bundle.revisions.map((r) => r.revised_at)), lastAndonAt: latest(bundle.andonCalls.map((c) => c.raised_at)) },
    bundle.contacts,
    now,
    calendar,
  );
  const contacts = [...bundle.contacts].reverse();
  if (!prompt && !contacts.length && !canLog) return null;

  const form = (
    <div className="flex flex-wrap items-end gap-3">
      <Field label="How" className="basis-36">
        <select className={field} value={channel} onChange={(e) => setChannel(e.target.value as ContactChannel)}>
          {(Object.keys(CHANNEL_LABEL) as ContactChannel[]).map((c) => (
            <option key={c} value={c}>
              {CHANNEL_LABEL[c]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Reached?" className="basis-40">
        <select className={field} value={reached ? 'yes' : 'no'} onChange={(e) => setReached(e.target.value === 'yes')}>
          <option value="yes">Yes, spoke / replied</option>
          <option value="no">No answer</option>
        </select>
      </Field>
      <Field label="What was said" className="min-w-64 flex-1">
        <input className={field} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Told new time 5 pm, customer OK" />
      </Field>
      <button
        type="button"
        className="genie-btn-secondary"
        disabled={busy || !note.trim()}
        onClick={async () => {
          if (await run(() => api.logCustomerContact(card.id, channel, reached, note.trim()))) {
            setOpen(false);
            setNote('');
            setReached(true);
          }
        }}
      >
        Save contact
      </button>
      <button type="button" className="genie-btn-secondary" onClick={() => setOpen(false)}>
        Cancel
      </button>
    </div>
  );

  return (
    <div className="flex flex-col gap-2">
      {prompt && (
        <div className="flex flex-col gap-2 rounded-genie-md border border-genie-warning-border bg-genie-warning-bg px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm text-genie-warning-fg">
              📞 <strong>Tell the customer</strong>: {CONTACT_TRIGGER_TEXT[prompt.trigger.kind]}
              {prompt.notReached && ` – last try (${formatDateTime(prompt.notReached.contacted_at)}) did not reach them`}.
            </span>
            {canLog && !open && (
              <button type="button" className="genie-btn-secondary ml-auto" onClick={() => setOpen(true)}>
                Log contact
              </button>
            )}
          </div>
          {open && form}
        </div>
      )}
      {!prompt && open && <div className="rounded-genie-md bg-genie-muted px-4 py-3">{form}</div>}
      {(contacts.length > 0 || (canLog && !prompt && !open)) && (
        <div className="flex flex-wrap items-center gap-3 text-xs text-genie-text-secondary">
          {canLog && !prompt && !open && (
            <button type="button" className="genie-btn-secondary" onClick={() => setOpen(true)}>
              📞 Log customer contact
            </button>
          )}
          {contacts.length > 0 && (
            <details>
              <summary className="cursor-pointer">
                {contacts.length} customer contact{contacts.length === 1 ? '' : 's'}
                {` · last ${formatDateTime(contacts[0].contacted_at)}`}
              </summary>
              <ul className="mt-1 flex flex-col gap-1">
                {contacts.map((c) => (
                  <li key={c.id}>
                    {formatDateTime(c.contacted_at)} · {CHANNEL_LABEL[c.channel]} · {c.reached ? 'reached' : <span className="text-genie-warning-fg">not reached</span>} –{' '}
                    <span className="text-genie-text">{c.note}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
