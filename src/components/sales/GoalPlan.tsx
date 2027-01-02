import React, { useEffect, useMemo, useState } from 'react';
import type { Pack, Rate, Warranty } from '../../lib/priceCalculator/index.ts';
import { inr, isOffered, offeredWarranties, packLabel, sortPacks, warrantyText } from '../../lib/priceCalculator/index.ts';
import { kwhText } from '../../lib/energy/index.ts';
import type { Lead } from '../../lib/salesLeads/index.ts';
import type { Chances, StageChance } from '../../lib/salesLeads/needs.ts';
import { DEFAULT_CHANCES, chanceMap, leadTypeLabel } from '../../lib/salesLeads/needs.ts';
import type { Order, OrderLineInput, Target } from '../../lib/salesTargets/index.ts';
import { addMonths, monthEnd, monthName, thisMonth } from '../../lib/salesTargets/index.ts';
import type { AddedStatus, Goal, GoalInput, GoalPlan as Plan, GoalPreview, GoalRow, PlanEvent, PlanStatus } from '../../lib/salesGoals/index.ts';
import { ADDED_STATUS_LABELS, PLAN_STATUS_LABELS, canAddGoals, canChangeGoal, checkGoal, cleanGoal, goalCounts, goalLinesText, goalPreview, goalProblem, lastDay, plannableLeads, suggestGoal, summarize, toGoalInput } from '../../lib/salesGoals/index.ts';
import { StagePill } from './LeadNeeds.tsx';
import type { ActivityWriteApi } from './Activities.tsx';
import { GoalNext } from './Activities.tsx';
import type { Activity } from '../../lib/salesActivities/index.ts';
import { dateText, todayIso } from './Orders.tsx';
import { ConfirmButton, ErrorBox, Field, KindNotice, LinkButton, errorText, field, formatDateTime } from '../vehicleService/ui.tsx';
import VoiceInput from '../VoiceInput.tsx';

type Salesperson = { user_id: string; name: string };

export interface GoalsApi extends ActivityWriteApi {
  listPlannedActivities(): Promise<Activity[]>;
  listPacks(): Promise<Pack[]>;
  listRates(): Promise<Rate[]>;
  /** KAN-263: warranty options with their prices (the goal's price follows the warranty). */
  listWarranties(): Promise<Warranty[]>;
  listLeads(): Promise<Lead[]>;
  listStageChances(): Promise<StageChance[]>;
  listSalespeople(): Promise<Salesperson[]>;
  listTargets(month: string): Promise<Target[]>;
  listOrders(from: string | null, to: string | null): Promise<Order[]>;
  listPlans(month: string): Promise<Plan[]>;
  listGoals(month: string): Promise<Goal[]>;
  listPlanEvents(month: string): Promise<PlanEvent[]>;
  ensurePlan(month: string): Promise<Plan>;
  addGoal(row: GoalRow): Promise<Goal>;
  updateGoal(id: string, change: Omit<GoalRow, 'month' | 'lead_id'>): Promise<Goal>;
  removeGoal(id: string): Promise<void>;
  /** KAN-273: the admin decides a goal added after the plan was approved. */
  decideAddedGoal(id: string, approve: boolean, comment: string | null, seenAt: string | null): Promise<void>;
  setPlanStatus(ownerId: string, month: string, status: PlanStatus, comment?: string | null): Promise<Plan>;
}

export function PlanStatusPill({ status }: { status: PlanStatus | null }) {
  const look =
    status === 'approved'
      ? 'border-genie-success-border bg-genie-success-bg text-genie-success-fg'
      : status === 'sent_back'
        ? 'border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg'
        : status === 'submitted'
          ? 'border-genie-info-border bg-genie-info-bg text-genie-info-fg'
          : 'border-genie-border bg-genie-muted text-genie-text-secondary';
  return <span className={`genie-pill ${look}`}>{status ? PLAN_STATUS_LABELS[status] : 'Not started'}</span>;
}

/** KAN-273: a goal added after the plan was approved. */
export function AddedPill({ status }: { status: AddedStatus }) {
  const look =
    status === 'approved'
      ? 'border-genie-success-border bg-genie-success-bg text-genie-success-fg'
      : status === 'declined'
        ? 'border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg'
        : 'border-genie-info-border bg-genie-info-bg text-genie-info-fg';
  return <span className={`genie-pill ${look}`}>{ADDED_STATUS_LABELS[status]}</span>;
}

interface Data {
  leads: Lead[];
  packs: Pack[];
  rates: Rate[];
  warranties: Warranty[];
  chances: Chances;
  targets: Target[];
  orders: Order[];
  plans: Plan[];
  goals: Goal[];
  events: PlanEvent[];
  people: Salesperson[];
  acts: Activity[];
}

/**
 * KAN-146: Plan my month. A salesperson sets goals on their leads toward the month's target and submits the plan;
 * the admin reviews each salesperson's plan, approves it or sends it back with a comment.
 */
export default function GoalPlan({ api, me, isAdmin, initial }: { api: GoalsApi; me: { id: string; name: string }; isAdmin: boolean; /** UI audit; leadId (KAN-259): from a lead's "Set a goal" */ initial?: { month?: string; review?: string; leadId?: string; mine?: boolean } }) {
  const [month, setMonth] = useState(initial?.month ?? thisMonth());
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [review, setReview] = useState<string | null>(initial?.review ?? null);
  // KAN-261: an admin who also sells has their own plan beside the team's
  const [adminTab, setAdminTab] = useState<'team' | 'mine'>(initial?.leadId || initial?.mine ? 'mine' : 'team');

  useEffect(() => {
    let cancelled = false;
    setData(null);
    (async () => {
      try {
        const [leads, packs, rates, warranties, ch, targets, orders, plans, goals, events, people, acts] = await Promise.all([
          api.listLeads(),
          api.listPacks(),
          api.listRates(),
          api.listWarranties(),
          api.listStageChances(),
          api.listTargets(month),
          api.listOrders(month, monthEnd(month)),
          api.listPlans(month),
          api.listGoals(month),
          api.listPlanEvents(month),
          isAdmin ? api.listSalespeople() : Promise.resolve([] as Salesperson[]),
          api.listPlannedActivities(),
        ]);
        if (!cancelled) setData({ leads, packs, rates, warranties, chances: ch.length ? chanceMap(ch) : DEFAULT_CHANCES, targets, orders, plans, goals, events, people, acts });
      } catch (e) {
        if (!cancelled) setError(errorText(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api, isAdmin, month]);

  const patch = (p: Partial<Data>) => setData((d) => (d ? { ...d, ...p } : d));
  const setPlan = (p: Plan) => setData((d) => (d ? { ...d, plans: [...d.plans.filter((x) => x.owner_id !== p.owner_id), p] } : d));
  const reloadEvents = async () => patch({ events: await api.listPlanEvents(month) });

  return (
    <div className="flex flex-col gap-4">
      <ErrorBox message={error} />
      <section className="genie-card">
        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2">
          <button type="button" className="flex h-12 min-w-12 items-center justify-center gap-1 px-2 text-genie-primary hover:underline" onClick={() => setMonth(addMonths(month, -1))}>
            <span aria-hidden="true">‹</span>
            <span className="max-sm:sr-only">Previous</span>
          </button>
          <h3 className="genie-card-title whitespace-nowrap text-center">{monthName(month)}</h3>
          <button type="button" className="flex h-12 min-w-12 items-center justify-center gap-1 px-2 text-genie-primary hover:underline" onClick={() => setMonth(addMonths(month, 1))}>
            <span className="max-sm:sr-only">Next</span>
            <span aria-hidden="true">›</span>
          </button>
        </div>
      </section>

      {!data ? (
        <p className="text-sm text-genie-text-secondary">Loading…</p>
      ) : (
        <>
          {isAdmin && !review && (
            <div className="grid grid-cols-2 gap-2" role="tablist" aria-label="Plans">
              {(['team', 'mine'] as const).map((t) => (
                <button key={t} type="button" role="tab" aria-selected={adminTab === t} className={adminTab === t ? 'genie-choice-selected' : 'genie-choice'} onClick={() => setAdminTab(t)}>
                  {t === 'team' ? 'Team plans' : 'My plan'}
                </button>
              ))}
            </div>
          )}
          {isAdmin && !review && adminTab === 'team' ? (
        <TeamPlans data={data} month={month} onOpen={setReview} />
      ) : (
        <PlanView
          api={api}
          data={data}
          month={month}
          ownerId={review ?? me.id}
          ownerName={review ? data.people.find((p) => p.user_id === review)?.name ?? 'Salesperson' : me.name}
          mode={review ? 'review' : 'own'}
          startLead={review ? undefined : initial?.leadId}
          onBack={isAdmin && review ? () => setReview(null) : undefined}
          onPlan={(p) => {
            setPlan(p);
            void reloadEvents().catch(() => undefined);
          }}
          onGoals={(goals) => patch({ goals })}
          onDecided={async () => {
            const [goals, events] = await Promise.all([api.listGoals(month), api.listPlanEvents(month)]);
            patch({ goals, events });
          }}
          onActs={(acts) => patch({ acts })}
          onError={setError}
          selfApprove={isAdmin && !review}
        />
          )}
        </>
      )}
    </div>
  );
}

function TeamPlans({ data, month, onOpen }: { data: Data; month: string; onOpen: (ownerId: string) => void }) {
  const today = todayIso();
  const rows = data.people.map((p) => {
    const plan = data.plans.find((x) => x.owner_id === p.user_id) ?? null;
    const goals = data.goals.filter((g) => g.owner_id === p.user_id);
    const leads = new Map(data.leads.map((l) => [l.id, l]));
    const sum = summarize(
      goals.filter(goalCounts).map((g) => ({ goal: g, check: checkGoal(g, leads.get(g.lead_id), data.packs, data.rates, data.chances, data.orders, today) })),
      data.targets.find((t) => t.owner_id === p.user_id) ?? null
    );
    return { p, plan, sum, added: goals.filter((g) => g.added_status === 'waiting').length, target: data.targets.find((t) => t.owner_id === p.user_id) ?? null };
  });
  const waiting = rows.filter((r) => r.plan?.status === 'submitted' || r.added > 0).length;
  return (
    <section className="genie-card">
      <div>
        <h3 className="genie-card-title">Goal plans for {monthName(month)}</h3>
        <p className="text-xs text-genie-text-secondary">{waiting ? `${waiting} waiting for your approval. ` : ''}Goals count on the dashboard only once they are approved.</p>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-genie-text-secondary">No salespeople yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-genie-border">
          {rows.map(({ p, plan, sum, added, target }) => (
            <li key={p.user_id}>
              <button type="button" className="flex min-h-12 w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 text-left hover:bg-genie-muted" onClick={() => onOpen(p.user_id)}>
                <span className="font-medium text-genie-text">{p.name}</span>
                <span className="flex flex-wrap items-center gap-2 text-sm text-genie-text-secondary">
                  <PlanStatusPill status={plan?.status ?? null} />
                  {added > 0 && <span className="genie-pill border-genie-info-border bg-genie-info-bg text-genie-info-fg">{added} added {added === 1 ? 'goal' : 'goals'} to approve</span>}
                  {sum.goals} {sum.goals === 1 ? 'goal' : 'goals'} · weighted {kwhText(sum.weightedKwh)}
                  {target ? ` of ${kwhText(target.kwh_target)}` : ' · no target'} ›
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** KAN-259: the three steps of a month's plan and where this plan is. */
function PlanSteps({ status, goals, added, mine, ownerName, month, selfApprove }: { status: PlanStatus | null; goals: number; /** KAN-273: added goals waiting for the admin. */ added: number; mine: boolean; ownerName: string; month: string; selfApprove?: boolean }) {
  const at = status === 'approved' ? 4 : status === 'submitted' ? 3 : goals > 0 ? 2 : 1;
  const steps = ['Add goals', 'Submit', selfApprove ? 'Approved' : 'Admin approves'];
  const now = mine
    ? status === 'approved'
      ? 'Your plan is approved. Now work each goal: keep a next activity on every lead until the order comes. You can still add goals below.'
      : status === 'submitted'
        ? 'Waiting for the admin to approve. Goals are locked until then.'
        : status === 'sent_back'
          ? 'The admin sent the plan back. Change the goals as asked, then submit again.'
          : goals > 0
            ? `Add a goal for every lead you expect to close in ${monthName(month)}, then submit the plan${selfApprove ? ' (as the admin, it is approved when you submit)' : ''}.`
            : `Start here: add a goal for each lead you expect to close in ${monthName(month)}.`
    : status === 'submitted'
      ? `${ownerName} is waiting for your decision: check the goals below, then approve or send back.`
      : status === 'approved'
        ? added > 0
          ? `You approved this plan. ${ownerName} added ${added} more ${added === 1 ? 'goal' : 'goals'}: approve or decline ${added === 1 ? 'it' : 'each one'} below.`
          : 'You approved this plan.'
        : status
          ? `${ownerName} is still working on the plan.`
          : `${ownerName} has not started a plan for ${monthName(month)}.`;
  return (
    <div className="flex flex-col gap-3">
      <ol className="grid grid-cols-3 gap-2" aria-label="Steps of the plan">
        {steps.map((label, i) => {
          const n = i + 1;
          const done = at > n;
          const current = at === n;
          return (
            <li
              key={label}
              aria-current={current ? 'step' : undefined}
              className={`flex flex-col items-center gap-1 rounded-genie-md border px-1 py-2 text-center text-sm ${
                current ? 'border-genie-primary bg-genie-info-bg font-semibold text-genie-text' : done ? 'border-genie-success-border bg-genie-success-bg text-genie-success-fg' : 'border-genie-border text-genie-text-secondary'
              }`}
            >
              <span aria-hidden="true">{done ? '✓' : n}</span>
              {label}
            </li>
          );
        })}
      </ol>
      <p className="text-sm text-genie-text">{now}</p>
    </div>
  );
}

function Progress({ value, of, label }: { value: number; of: number | null; label: string }) {
  const pct = of && of > 0 ? Math.min(100, Math.round((value / of) * 100)) : null;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm text-genie-text">{label}</p>
      {pct !== null && (
        <div className="h-3 w-full overflow-hidden rounded-full bg-genie-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
          <div className={`h-full ${pct >= 100 ? 'bg-genie-success-fg' : 'bg-genie-primary'}`} style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}

function PlanView({
  api,
  data,
  month,
  ownerId,
  ownerName,
  mode,
  startLead,
  selfApprove,
  onBack,
  onPlan,
  onGoals,
  onDecided,
  onActs,
  onError,
}: {
  api: GoalsApi;
  data: Data;
  month: string;
  ownerId: string;
  ownerName: string;
  mode: 'own' | 'review';
  /** KAN-259: from a lead's "Set a goal": choose this lead in "Add a goal". */
  startLead?: string;
  /** KAN-261: an admin's own plan is approved when they submit it. */
  selfApprove?: boolean;
  onBack?: () => void;
  onPlan: (p: Plan) => void;
  onGoals: (goals: Goal[]) => void;
  /** KAN-273: an added goal was approved or declined. */
  onDecided: () => Promise<void>;
  onActs: (acts: Activity[]) => void;
  onError: (m: string | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [comment, setComment] = useState('');
  const today = todayIso();
  const plan = data.plans.find((p) => p.owner_id === ownerId) ?? null;
  const target = data.targets.find((t) => t.owner_id === ownerId) ?? null;
  const goals = data.goals.filter((g) => g.owner_id === ownerId);
  const leads = useMemo(() => new Map(data.leads.map((l) => [l.id, l])), [data.leads]);
  const checks = goals.map((g) => ({ goal: g, check: checkGoal(g, leads.get(g.lead_id), data.packs, data.rates, data.chances, data.orders, today) }));
  const sum = summarize(checks.filter((c) => goalCounts(c.goal)), target);
  const added = goals.filter((g) => g.added_status === 'waiting');
  const events = data.events.filter((e) => e.owner_id === ownerId);
  const mine = mode === 'own';
  const status = plan?.status ?? null;

  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    onError(null);
    try {
      await f();
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const move = (to: PlanStatus, c?: string | null) => run(async () => onPlan(await api.setPlanStatus(ownerId, month, to, c)));
  // KAN-261: an admin's own plan: submit, then approve at once (the database allows both for an admin)
  const submit = () =>
    run(async () => {
      const submitted = await api.setPlanStatus(ownerId, month, 'submitted');
      onPlan(selfApprove ? await api.setPlanStatus(ownerId, month, 'approved', null) : submitted);
    });

  return (
    <>
      {onBack && (
        <div>
          <LinkButton onClick={onBack}>‹ All plans</LinkButton>
        </div>
      )}

      {/* 1. Where the plan is and what to do now */}
      <section className="genie-card">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="genie-card-title">{mine ? `My plan for ${monthName(month)}` : `${ownerName}'s plan for ${monthName(month)}`}</h3>
          <PlanStatusPill status={status} />
        </div>
        <PlanSteps status={status} goals={goals.length} added={added.length} mine={mine} ownerName={ownerName} month={month} selfApprove={selfApprove} />
        {status === 'sent_back' && plan?.admin_comment && <KindNotice title="What the admin asked" next={plan.admin_comment} />}
        {status === 'approved' && plan?.admin_comment && <p className="text-sm text-genie-text-secondary">Admin's note: {plan.admin_comment}</p>}
        {mine && (status === 'submitted' || status === 'approved') && (
          <div>
            <ConfirmButton link question={status === 'approved' ? 'Reopen the plan to change approved goals? The whole plan stops counting until the admin approves it again. To add a goal you do not need to reopen.' : 'Reopen the plan to change goals? It goes back to draft.'} confirmLabel="Reopen plan" disabled={busy} onConfirm={() => move('draft')}>
              {status === 'approved' ? 'Reopen plan to change approved goals' : 'Reopen plan to change goals'}
            </ConfirmButton>
          </div>
        )}
      </section>

      {/* 2. Against the target */}
      <section className="genie-card">
        <h3 className="genie-card-title">Against the target</h3>
        {target ? (
          <>
            <Progress value={sum.weightedKwh} of={Number(target.kwh_target)} label={`Planned ${kwhText(sum.weightedKwh)} of ${kwhText(target.kwh_target)} target`} />
            <p className="text-sm text-genie-text-secondary">
              Revenue planned {inr(sum.weightedRevenue)} of {inr(target.revenue_target)} (before GST)
              {sum.wonKwh > 0 ? ` · won so far ${kwhText(sum.wonKwh)}, ${inr(sum.wonRevenue)}` : ''}
            </p>
            {added.length > 0 && (
              <p className="text-sm text-genie-text-secondary">
                {added.length} added {added.length === 1 ? 'goal' : 'goals'} ({kwhText(added.reduce((a, g) => a + Number(g.goal_kwh), 0))}) not counted yet: waiting for approval.
              </p>
            )}
            {sum.gapKwh !== null && sum.gapKwh > 0 && (
              <p className="text-sm font-medium text-genie-warning-fg">
                {kwhText(sum.gapKwh)} short.{' '}
                {mine ? (sum.moreLeads ? `Add about ${sum.moreLeads} more ${sum.moreLeads === 1 ? 'lead' : 'leads'}, or move leads to a later stage.` : 'Add goals on more leads.') : ''}
              </p>
            )}
            {sum.gapKwh === 0 && <p className="text-sm font-medium text-genie-success-fg">The goals cover the target.</p>}
          </>
        ) : (
          <p className="text-sm text-genie-text-secondary">No target for {monthName(month)} yet: the admin sets it in Sales → Targets. You can still plan goals.</p>
        )}
        <details>
          <summary className="flex min-h-12 cursor-pointer items-center text-sm text-genie-primary">How is "planned" counted?</summary>
          <p className="pb-2 text-sm text-genie-text-secondary">
            Each goal counts by its lead's chance of closing: {Object.entries(data.chances).filter(([k]) => k !== 'lost' && k !== 'customer').map(([k, v]) => `${k[0].toUpperCase()}${k.slice(1)} ${v} %`).join(', ')}. Moving a lead to a later stage raises its share.
          </p>
        </details>
      </section>

      {/* 3. Add a goal (not while the plan waits for approval) */}
      {mine && canAddGoals(plan) && <AddGoal approved={status === 'approved'} selfApprove={selfApprove} api={api} data={data} month={month} ownerId={ownerId} goals={goals} startLead={startLead} onAdded={(g, p) => { onPlan(p); onGoals([...data.goals, g]); }} onError={onError} />}

      {/* 4. The goals, then the next step */}
      <section className="genie-card">
        <h3 className="genie-card-title">{mine ? 'My goals' : 'Goals'} ({goals.length})</h3>
        {goals.length === 0 ? (
          <p className="text-sm text-genie-text-secondary">{mine ? 'No goals yet. Add one above.' : 'No goals.'}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-genie-border">
            {checks.map(({ goal, check }) => (
              <GoalItem
                key={goal.id}
                api={api}
                goal={goal}
                check={check}
                lead={leads.get(goal.lead_id)}
                data={data}
                month={month}
                editable={mine && canChangeGoal(plan, goal)}
                decide={!mine && status === 'approved' && goal.added_status === 'waiting' ? <DecideAdded api={api} goal={goal} onDecided={onDecided} onError={onError} /> : null}
                next={goal.added_status === 'declined' ? null : <GoalNext api={api} goal={goal} lead={leads.get(goal.lead_id)} activities={data.acts} today={today} editable={mine && check.wonKwh < Number(goal.goal_kwh)} onAdded={(rows) => onActs([...data.acts, ...rows])} onError={onError} />}
                onSaved={(g) => onGoals(data.goals.map((x) => (x.id === g.id ? g : x)))}
                onRemoved={() => onGoals(data.goals.filter((x) => x.id !== goal.id))}
                onError={onError}
              />
            ))}
          </ul>
        )}
        {mine && (status === 'draft' || status === 'sent_back' || !status) && goals.length > 0 && (
          <div className="flex flex-col gap-2 border-t border-genie-border pt-3">
            <p className="text-sm text-genie-text-secondary">
              {selfApprove ? 'Done adding goals? As the admin, your plan is approved when you submit it; the goals then count on the dashboard.' : 'Done adding goals? Send the plan to the admin. Goals count on the dashboard once it is approved.'}
            </p>
            <div>
              <button type="button" className="genie-btn-primary" disabled={busy} onClick={submit}>
                {selfApprove ? 'Submit my plan' : 'Submit plan for approval'}
              </button>
            </div>
          </div>
        )}
        {mode === 'review' && status === 'submitted' && (
          <div className="flex flex-col gap-3 border-t border-genie-border pt-3">
            <Field label="Comment (needed to send back)" className="w-full">
              <VoiceInput voiceLabel="Comment" value={comment} maxLength={500} autoComplete="off" placeholder="What to change before approval" onValueChange={(v) => setComment(v)} />
            </Field>
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className="genie-btn-primary" disabled={busy} onClick={() => move('approved', comment.trim() || null)}>
                Approve plan
              </button>
              <button type="button" className="genie-btn-secondary" disabled={busy || !comment.trim()} onClick={() => move('sent_back', comment.trim())}>
                Send back
              </button>
            </div>
          </div>
        )}
      </section>

      {events.length > 0 && (
        <section className="genie-card">
          <details>
            <summary className="flex min-h-12 cursor-pointer items-center font-semibold text-genie-text">Plan history ({events.length})</summary>
            <ul className="flex flex-col gap-1 text-sm text-genie-text-secondary">
              {events.map((e) => (
                <li key={e.id}>
                  {formatDateTime(e.changed_at)} · {PLAN_STATUS_LABELS[e.to_status]} · {e.goals} {e.goals === 1 ? 'goal' : 'goals'}, {kwhText(e.goal_kwh)}
                  {e.comment ? ` · “${e.comment}”` : ''}
                </li>
              ))}
            </ul>
          </details>
        </section>
      )}
    </>
  );
}

/**
 * KAN-263: the goal is set from battery models and the warranty sold, like an order; kWh and the price-list value
 * are worked out. Revenue left empty = the price-list value.
 */
export function GoalFields({
  draft,
  setDraft,
  month,
  packs,
  warranties,
  preview,
}: {
  draft: GoalInput;
  setDraft: (g: GoalInput) => void;
  month: string;
  packs: Pack[];
  warranties: Warranty[];
  preview: GoalPreview;
}) {
  const offered = sortPacks(packs.filter((p) => isOffered(p, preview.warranty) || draft.lines.some((l) => l.pack_id === p.id)));
  const offeredW = offeredWarranties(warranties);
  const setLine = (i: number, line: OrderLineInput) => setDraft({ ...draft, lines: draft.lines.map((l, j) => (j === i ? line : l)) });
  const w = preview.warranty;
  return (
    <div className="flex flex-col gap-3">
      {draft.lines.map((l, i) => (
        <div key={i} className="flex flex-wrap items-end gap-3">
          <Field label="Battery" className="basis-56 grow">
            <select className={field} value={l.pack_id} onChange={(e) => setLine(i, { ...l, pack_id: e.target.value })}>
              <option value="">Choose…</option>
              {offered.map((p) => (
                <option key={p.id} value={p.id}>
                  {packLabel(p)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="How many" className="basis-28">
            <input className={field} inputMode="numeric" autoComplete="off" value={l.quantity} onChange={(e) => setLine(i, { ...l, quantity: e.target.value })} />
          </Field>
          {draft.lines.length > 1 && (
            <LinkButton danger onClick={() => setDraft({ ...draft, lines: draft.lines.filter((_, j) => j !== i) })}>
              Remove
            </LinkButton>
          )}
        </div>
      ))}
      <div>
        <LinkButton onClick={() => setDraft({ ...draft, lines: [...draft.lines, { pack_id: '', quantity: '' }] })}>+ Another battery</LinkButton>
      </div>
      {offeredW.length > 1 ? (
        <Field label="Warranty" className="w-full max-w-md">
          <select className={field} value={w?.id ?? ''} onChange={(e) => setDraft({ ...draft, warranty_id: e.target.value })}>
            {offeredW.map((x) => (
              <option key={x.id} value={x.id}>
                {warrantyText(x)}
              </option>
            ))}
          </select>
        </Field>
      ) : w ? (
        <p className="text-sm text-genie-text-secondary">Warranty: {warrantyText(w)}</p>
      ) : null}
      <p className="text-sm text-genie-text-secondary">
        {preview.count} {preview.count === 1 ? 'battery' : 'batteries'} · <span className="font-semibold text-genie-text">{kwhText(preview.kwh)}</span>
        {preview.listValue !== null ? ` · price list ${inr(preview.listValue)} before GST` : ' · no price per Wh for one of the batteries'}
        {w ? ` · ${w.name}` : ''}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Revenue before GST (₹)" className="basis-48 grow">
          <input
            className={field}
            inputMode="decimal"
            autoComplete="off"
            placeholder={preview.listValue !== null ? `${Number(preview.listValue)} (price list)` : 'Agreed value'}
            value={draft.revenue}
            onChange={(e) => setDraft({ ...draft, revenue: e.target.value })}
          />
        </Field>
        <Field label="Close by" className="basis-44">
          <input className={field} type="date" min={month} max={lastDay(month)} value={draft.close_by} onChange={(e) => setDraft({ ...draft, close_by: e.target.value })} />
        </Field>
        <Field label="Note (optional)" className="basis-56 grow">
          <VoiceInput voiceLabel="Note" maxLength={300} autoComplete="off" placeholder="How you will win it" value={draft.note} onValueChange={(v) => setDraft({ ...draft, note: v })} />
        </Field>
      </div>
    </div>
  );
}

/** KAN-263: "Goal 14.4 kWh · ₹1,71,360 · by 31 Dec", then the batteries and warranty (or "kWh typed" on older goals). */
export function GoalSummary({ goal }: { goal: Goal }) {
  const lines = goalLinesText(goal);
  return (
    <>
      <p className="text-sm text-genie-text">
        Goal <span className="font-semibold">{kwhText(goal.goal_kwh)}</span> · {inr(goal.goal_revenue)} · by {dateText(goal.close_by)}
      </p>
      <p className="text-sm text-genie-text-secondary">{lines ? `${lines}${goal.warranty_name ? ` · ${goal.warranty_name}` : ''}` : 'kWh typed by hand; Change to choose the batteries.'}</p>
    </>
  );
}

function GoalItem({
  api,
  goal,
  check,
  lead,
  data,
  month,
  editable,
  decide,
  next,
  onSaved,
  onRemoved,
  onError,
}: {
  api: GoalsApi;
  data: Data;
  goal: Goal;
  check: ReturnType<typeof checkGoal>;
  lead: Lead | undefined;
  month: string;
  editable: boolean;
  /** KAN-273: approve or decline (admin). */
  decide: React.ReactNode;
  next: React.ReactNode;
  onSaved: (g: Goal) => void;
  onRemoved: () => void;
  onError: (m: string | null) => void;
}) {
  const [draft, setDraft] = useState<GoalInput | null>(null);
  const [busy, setBusy] = useState(false);
  const preview = draft ? goalPreview(draft, data.packs, data.warranties, data.rates) : null;
  const problem = draft && preview ? goalProblem(draft, month, preview) : null;
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    onError(null);
    try {
      await f();
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const save = () =>
    draft &&
    preview &&
    !problem &&
    run(async () => {
      const { month: _m, lead_id: _l, ...change } = cleanGoal(month, draft, preview, data.packs);
      onSaved(await api.updateGoal(goal.id, change));
      setDraft(null);
    });
  const dealer = lead?.lead_type === 'dealer';
  const reached = check.wonKwh >= Number(goal.goal_kwh);
  return (
    <li className="flex flex-col gap-1 py-3">
      <span className="flex flex-wrap items-center gap-2 font-medium text-genie-text">
        {lead?.name ?? 'Lead no longer yours'}
        <StagePill stage={check.stage} />
        {goal.added_status && <AddedPill status={goal.added_status} />}
        {dealer && <span className="text-sm font-normal text-genie-text-secondary">Dealer, per month</span>}
      </span>
      <GoalSummary goal={goal} />
      {goal.added_status === 'declined' && goal.added_comment && <KindNotice title="Why the admin declined it" next={goal.added_comment} />}
      <p className="text-sm text-genie-text-secondary">
        {goalCounts(goal) ? 'Counts' : 'Not counted yet; would count'} {kwhText(check.weightedKwh)} ({check.chance} %){check.wonKwh > 0 ? ` · won ${kwhText(check.wonKwh)}` : ''}
      </p>
      {goal.note && <p className="text-sm text-genie-text-secondary">Note: {goal.note}</p>}
      {reached ? <p className="text-sm font-medium text-genie-success-fg">Goal reached.</p> : next}
      {check.warnings.map((w) => (
        <p key={w} className="text-sm font-medium text-genie-warning-fg">
          {w}
        </p>
      ))}
      {decide}
      {editable && !draft && (
        <div className="flex flex-wrap items-center gap-x-4">
          <LinkButton onClick={() => setDraft(toGoalInput(goal, lead))}>Change</LinkButton>
          <ConfirmButton link danger question={`Remove the goal for ${lead?.name ?? 'this lead'}?`} confirmLabel="Remove goal" disabled={busy} onConfirm={() => run(async () => { await api.removeGoal(goal.id); onRemoved(); })}>
            Remove
          </ConfirmButton>
        </div>
      )}
      {draft && preview && (
        <div className="flex flex-col gap-3 rounded-genie-md border border-genie-border p-3">
          <GoalFields draft={draft} setDraft={setDraft} month={month} packs={data.packs} warranties={data.warranties} preview={preview} />
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="genie-btn-secondary" disabled={busy || !!problem} onClick={save}>
              Save goal
            </button>
            <LinkButton onClick={() => setDraft(null)}>Cancel</LinkButton>
          </div>
          {problem && <KindNotice title="Not saved yet" next={problem} />}
        </div>
      )}
    </li>
  );
}

/** KAN-273: the admin approves or declines one goal added after the plan was approved. */
function DecideAdded({ api, goal, onDecided, onError }: { api: GoalsApi; goal: Goal; onDecided: () => Promise<void>; onError: (m: string | null) => void }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const decide = async (approve: boolean) => {
    setBusy(true);
    onError(null);
    try {
      await api.decideAddedGoal(goal.id, approve, reason.trim() || null, goal.updated_at ?? null);
      await onDecided();
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-3 rounded-genie-md border border-genie-border p-3">
      <Field label="Reason (needed to decline)" className="w-full">
        <VoiceInput voiceLabel="Reason" value={reason} maxLength={300} autoComplete="off" placeholder="Why this goal is not accepted" onValueChange={(v) => setReason(v)} />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => decide(true)}>
          Approve goal
        </button>
        <button type="button" className="genie-btn-secondary" disabled={busy || !reason.trim()} onClick={() => decide(false)}>
          Decline
        </button>
      </div>
    </div>
  );
}

const emptyGoal = (month: string): GoalInput => ({ lead_id: '', lines: [{ pack_id: '', quantity: '' }], warranty_id: '', revenue: '', close_by: lastDay(month), note: '' });

function AddGoal({ approved, selfApprove, api, data, month, ownerId, goals, startLead, onAdded, onError }: { /** KAN-273: the plan is approved already. */ approved: boolean; selfApprove?: boolean; api: GoalsApi; data: Data; month: string; ownerId: string; goals: Goal[]; startLead?: string; onAdded: (g: Goal, p: Plan) => void; onError: (m: string | null) => void }) {
  const options = plannableLeads(data.leads, ownerId, goals);
  const [draft, setDraft] = useState<GoalInput>(() => {
    const lead = startLead ? options.find((l) => l.id === startLead) : undefined;
    return lead ? suggestGoal(lead, month) : emptyGoal(month);
  });
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const preview = goalPreview(draft, data.packs, data.warranties, data.rates);
  const problem = goalProblem(draft, month, preview);
  const pick = (id: string) => {
    const lead = data.leads.find((l) => l.id === id);
    setDraft(lead ? suggestGoal(lead, month) : emptyGoal(month));
  };
  const add = async () => {
    setTried(true);
    if (problem) return;
    setBusy(true);
    onError(null);
    try {
      const plan = await api.ensurePlan(month);
      const goal = await api.addGoal(cleanGoal(month, draft, preview, data.packs));
      onAdded(goal, plan);
      setDraft(emptyGoal(month));
      setTried(false);
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  if (options.length === 0)
    return (
      <section className="genie-card">
        <h3 className="genie-card-title">Add a goal</h3>
        <p className="text-sm text-genie-text-secondary">Every open lead of yours has a goal for {monthName(month)}. Add leads in Sales → Leads to plan more.</p>
      </section>
    );
  const chosen = data.leads.find((l) => l.id === draft.lead_id);
  return (
    <section className="genie-card">
      <div>
        <h3 className="genie-card-title">Add a goal</h3>
        <p className="text-sm text-genie-text-secondary">Choose a lead you expect to close in {monthName(month)}, then the batteries and warranty you expect to sell. kWh and price come from them.</p>
        {approved && (
          <p className="text-sm font-medium text-genie-text">
            {selfApprove ? 'Your plan is approved already: a goal you add now counts at once.' : 'Your plan is approved already: a goal you add now goes to the admin and counts once approved. Your approved goals keep counting.'}
          </p>
        )}
      </div>
      <Field label="Lead" className="w-full">
        <select className={field} value={draft.lead_id} onChange={(e) => pick(e.target.value)}>
          <option value="">Choose a lead…</option>
          {options.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
              {l.company ? ` · ${l.company}` : ''} ({(l.stage ?? 'lead').replace('_', ' ')})
            </option>
          ))}
        </select>
      </Field>
      {chosen && !(chosen.needs ?? []).some((n) => n.pack_id) && <p className="text-sm text-genie-text-secondary">{chosen.name}'s need has none of our batteries chosen: pick them here.</p>}
      {draft.lead_id && <GoalFields draft={draft} setDraft={setDraft} month={month} packs={data.packs} warranties={data.warranties} preview={preview} />}
      {draft.lead_id && (
        <div>
          <button type="button" className="genie-btn-secondary" disabled={busy} onClick={add}>
            Add goal
          </button>
        </div>
      )}
      {tried && problem && <KindNotice title="Goal not added yet" next={problem} />}
    </section>
  );
}
