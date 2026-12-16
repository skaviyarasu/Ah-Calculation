import React, { useEffect, useMemo, useState } from 'react';
import type { Pack, Rate } from '../../lib/priceCalculator/index.ts';
import { inr } from '../../lib/priceCalculator/index.ts';
import { kwhText } from '../../lib/energy/index.ts';
import type { Lead } from '../../lib/salesLeads/index.ts';
import type { Chances, StageChance } from '../../lib/salesLeads/needs.ts';
import { DEFAULT_CHANCES, chanceMap, leadTypeLabel } from '../../lib/salesLeads/needs.ts';
import type { Order, Target } from '../../lib/salesTargets/index.ts';
import { addMonths, monthEnd, monthName, thisMonth } from '../../lib/salesTargets/index.ts';
import type { Goal, GoalInput, GoalPlan as Plan, GoalRow, PlanEvent, PlanStatus } from '../../lib/salesGoals/index.ts';
import { PLAN_STATUS_LABELS, canEditGoals, checkGoal, cleanGoal, goalProblem, lastDay, plannableLeads, suggestGoal, summarize, toGoalInput } from '../../lib/salesGoals/index.ts';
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
  setPlanStatus(ownerId: string, month: string, status: PlanStatus, comment?: string | null): Promise<Plan>;
}

function Kpi({ label, value, caption }: { label: string; value: React.ReactNode; caption?: React.ReactNode }) {
  return (
    <div className="genie-kpi">
      <p className="text-sm font-medium text-genie-text-secondary">{label}</p>
      <p className="break-words text-[28px] font-semibold text-genie-text">{value}</p>
      <p className="min-h-[17px] text-xs text-genie-text-secondary">{caption ?? ''}</p>
    </div>
  );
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

interface Data {
  leads: Lead[];
  packs: Pack[];
  rates: Rate[];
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
export default function GoalPlan({ api, me, isAdmin, initial }: { api: GoalsApi; me: { id: string; name: string }; isAdmin: boolean; /** UI audit */ initial?: { month?: string; review?: string } }) {
  const [month, setMonth] = useState(initial?.month ?? thisMonth());
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [review, setReview] = useState<string | null>(initial?.review ?? null);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    (async () => {
      try {
        const [leads, packs, rates, ch, targets, orders, plans, goals, events, people, acts] = await Promise.all([
          api.listLeads(),
          api.listPacks(),
          api.listRates(),
          api.listStageChances(),
          api.listTargets(month),
          api.listOrders(month, monthEnd(month)),
          api.listPlans(month),
          api.listGoals(month),
          api.listPlanEvents(month),
          isAdmin ? api.listSalespeople() : Promise.resolve([] as Salesperson[]),
          api.listPlannedActivities(),
        ]);
        if (!cancelled) setData({ leads, packs, rates, chances: ch.length ? chanceMap(ch) : DEFAULT_CHANCES, targets, orders, plans, goals, events, people, acts });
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
      ) : isAdmin && !review ? (
        <TeamPlans data={data} month={month} onOpen={setReview} />
      ) : (
        <PlanView
          api={api}
          data={data}
          month={month}
          ownerId={review ?? me.id}
          ownerName={review ? data.people.find((p) => p.user_id === review)?.name ?? 'Salesperson' : me.name}
          mode={review ? 'review' : 'own'}
          onBack={isAdmin ? () => setReview(null) : undefined}
          onPlan={(p) => {
            setPlan(p);
            void reloadEvents().catch(() => undefined);
          }}
          onGoals={(goals) => patch({ goals })}
          onActs={(acts) => patch({ acts })}
          onError={setError}
        />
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
      goals.map((g) => ({ goal: g, check: checkGoal(g, leads.get(g.lead_id), data.packs, data.rates, data.chances, data.orders, today) })),
      data.targets.find((t) => t.owner_id === p.user_id) ?? null
    );
    return { p, plan, sum, target: data.targets.find((t) => t.owner_id === p.user_id) ?? null };
  });
  const waiting = rows.filter((r) => r.plan?.status === 'submitted').length;
  return (
    <section className="genie-card">
      <div>
        <h3 className="genie-card-title">Goal plans for {monthName(month)}</h3>
        <p className="text-xs text-genie-text-secondary">{waiting ? `${waiting} waiting for your approval. ` : ''}Goals count on the dashboard only once the plan is approved.</p>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-genie-text-secondary">No salespeople yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-genie-border">
          {rows.map(({ p, plan, sum, target }) => (
            <li key={p.user_id}>
              <button type="button" className="flex min-h-12 w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 text-left hover:bg-genie-muted" onClick={() => onOpen(p.user_id)}>
                <span className="font-medium text-genie-text">{p.name}</span>
                <span className="flex flex-wrap items-center gap-2 text-sm text-genie-text-secondary">
                  <PlanStatusPill status={plan?.status ?? null} />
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

function PlanView({
  api,
  data,
  month,
  ownerId,
  ownerName,
  mode,
  onBack,
  onPlan,
  onGoals,
  onActs,
  onError,
}: {
  api: GoalsApi;
  data: Data;
  month: string;
  ownerId: string;
  ownerName: string;
  mode: 'own' | 'review';
  onBack?: () => void;
  onPlan: (p: Plan) => void;
  onGoals: (goals: Goal[]) => void;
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
  const sum = summarize(checks, target);
  const editable = mode === 'own' && canEditGoals(plan);
  const events = data.events.filter((e) => e.owner_id === ownerId);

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
  const move = (status: PlanStatus, c?: string | null) => run(async () => onPlan(await api.setPlanStatus(ownerId, month, status, c)));

  return (
    <>
      {onBack && (
        <div>
          <LinkButton onClick={onBack}>‹ All plans</LinkButton>
        </div>
      )}
      <section className="genie-card">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="genie-card-title">{mode === 'own' ? 'My plan' : `${ownerName}'s plan`}</h3>
            <p className="text-xs text-genie-text-secondary">
              {target ? `Target ${kwhText(target.kwh_target)} and ${inr(target.revenue_target)} before GST.` : 'No target set for this month yet.'} Goals are weighted by each lead's chance of closing.
            </p>
          </div>
          <PlanStatusPill status={plan?.status ?? null} />
        </div>
        {plan?.status === 'sent_back' && plan.admin_comment && <KindNotice title="Sent back by the admin" next={plan.admin_comment} />}
        {plan?.status === 'approved' && (
          <p className="text-sm text-genie-success-fg">
            Approved {formatDateTime(plan.decided_at)}
            {plan.admin_comment ? `: ${plan.admin_comment}` : ''}
          </p>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Kpi
            label={target ? `Weighted kWh of ${kwhText(target.kwh_target)}` : 'Weighted kWh'}
            value={kwhText(sum.weightedKwh)}
            caption={`goals ${kwhText(sum.goalKwh)} · won ${kwhText(sum.wonKwh)}`}
          />
          <Kpi
            label={target ? `Weighted revenue of ${inr(target.revenue_target)}` : 'Weighted revenue'}
            value={inr(sum.weightedRevenue)}
            caption={`goals ${inr(sum.goalRevenue)} · won ${inr(sum.wonRevenue)}`}
          />
        </div>
        {sum.gapKwh !== null && sum.gapKwh > 0 && (
          <KindNotice
            title={`${kwhText(sum.gapKwh)} short of the target`}
            next={sum.moreLeads ? `About ${sum.moreLeads} more ${sum.moreLeads === 1 ? 'lead' : 'leads'} like your average goal, or move leads to a later stage.` : 'Add goals on more leads.'}
          />
        )}
        {sum.gapKwh === 0 && <p className="text-sm text-genie-success-fg">The weighted goals cover the kWh target.</p>}

        {mode === 'own' && (plan?.status === 'draft' || plan?.status === 'sent_back' || !plan) && (
          <div>
            <button type="button" className="genie-btn-primary" disabled={busy || goals.length === 0} onClick={() => move('submitted')}>
              Submit plan for approval
            </button>
          </div>
        )}
        {mode === 'own' && (plan?.status === 'submitted' || plan?.status === 'approved') && (
          <div>
            <ConfirmButton link question={`Reopen the plan to change goals? It ${plan.status === 'approved' ? 'stops counting until the admin approves it again' : 'goes back to draft'}.`} confirmLabel="Reopen plan" disabled={busy} onConfirm={() => move('draft')}>
              Reopen plan to change goals
            </ConfirmButton>
          </div>
        )}
        {mode === 'review' && plan?.status === 'submitted' && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Comment (needed to send back)" className="basis-72 grow">
                <VoiceInput voiceLabel="Comment" value={comment} maxLength={500} autoComplete="off" placeholder="What to change before approval" onValueChange={(v) => setComment(v)} />
              </Field>
              <button type="button" className="genie-btn-secondary" disabled={busy || !comment.trim()} onClick={() => move('sent_back', comment.trim())}>
                Send back
              </button>
            </div>
            <div>
              <button type="button" className="genie-btn-primary" disabled={busy} onClick={() => move('approved', comment.trim() || null)}>
                Approve plan
              </button>
            </div>
          </div>
        )}
        {mode === 'review' && plan?.status !== 'submitted' && <p className="text-sm text-genie-text-secondary">{plan ? 'Nothing to decide: the plan is not submitted.' : `${ownerName} has not started a plan for this month.`}</p>}
      </section>

      <section className="genie-card">
        <h3 className="genie-card-title">Goals ({goals.length})</h3>
        {goals.length === 0 ? (
          <p className="text-sm text-genie-text-secondary">{mode === 'own' ? 'No goals yet. Add a goal for each lead you plan to win this month.' : 'No goals.'}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-genie-border">
            {checks.map(({ goal, check }) => (
              <GoalItem
                key={goal.id}
                api={api}
                goal={goal}
                check={check}
                lead={leads.get(goal.lead_id)}
                month={month}
                editable={editable}
                next={<GoalNext api={api} goal={goal} lead={leads.get(goal.lead_id)} activities={data.acts} today={today} editable={mode === 'own' && check.wonKwh < Number(goal.goal_kwh)} onAdded={(rows) => onActs([...data.acts, ...rows])} onError={onError} />}
                onSaved={(g) => onGoals(data.goals.map((x) => (x.id === g.id ? g : x)))}
                onRemoved={() => onGoals(data.goals.filter((x) => x.id !== goal.id))}
                onError={onError}
              />
            ))}
          </ul>
        )}
        {editable && <AddGoal api={api} data={data} month={month} ownerId={ownerId} goals={goals} onAdded={(g, p) => { onPlan(p); onGoals([...data.goals, g]); }} onError={onError} />}
        {mode === 'own' && !editable && <p className="text-sm text-genie-text-secondary">Goals are locked while the plan is {plan?.status === 'approved' ? 'approved' : 'waiting for approval'}.</p>}
      </section>

      {events.length > 0 && (
        <section className="genie-card">
          <h3 className="genie-card-title">Plan history</h3>
          <ul className="flex flex-col gap-1 text-sm text-genie-text-secondary">
            {events.map((e) => (
              <li key={e.id}>
                {formatDateTime(e.changed_at)} · {PLAN_STATUS_LABELS[e.to_status]} · {e.goals} {e.goals === 1 ? 'goal' : 'goals'}, {kwhText(e.goal_kwh)}
                {e.comment ? ` · “${e.comment}”` : ''}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function GoalFields({ draft, setDraft, month }: { draft: GoalInput; setDraft: (g: GoalInput) => void; month: string }) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <Field label="Goal kWh" className="basis-28 grow">
        <input className={field} inputMode="decimal" autoComplete="off" value={draft.kwh} onChange={(e) => setDraft({ ...draft, kwh: e.target.value })} />
      </Field>
      <Field label="Revenue before GST (₹)" className="basis-40 grow">
        <input className={field} inputMode="decimal" autoComplete="off" value={draft.revenue} onChange={(e) => setDraft({ ...draft, revenue: e.target.value })} />
      </Field>
      <Field label="Close by" className="basis-44">
        <input className={field} type="date" min={month} max={lastDay(month)} value={draft.close_by} onChange={(e) => setDraft({ ...draft, close_by: e.target.value })} />
      </Field>
      <Field label="Note (optional)" className="basis-56 grow">
        <VoiceInput voiceLabel="Note" maxLength={300} autoComplete="off" placeholder="How you will win it" value={draft.note} onValueChange={(v) => setDraft({ ...draft, note: v })} />
      </Field>
    </div>
  );
}

function GoalItem({
  api,
  goal,
  check,
  lead,
  month,
  editable,
  next,
  onSaved,
  onRemoved,
  onError,
}: {
  api: GoalsApi;
  goal: Goal;
  check: ReturnType<typeof checkGoal>;
  lead: Lead | undefined;
  month: string;
  editable: boolean;
  next: React.ReactNode;
  onSaved: (g: Goal) => void;
  onRemoved: () => void;
  onError: (m: string | null) => void;
}) {
  const [draft, setDraft] = useState<GoalInput | null>(null);
  const [busy, setBusy] = useState(false);
  const problem = draft ? goalProblem(draft, month) : null;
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
    !problem &&
    run(async () => {
      const { month: _m, lead_id: _l, ...change } = cleanGoal(month, draft);
      onSaved(await api.updateGoal(goal.id, change));
      setDraft(null);
    });
  const dealer = lead?.lead_type === 'dealer';
  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="flex flex-wrap items-center gap-2 font-medium text-genie-text">
          {lead?.name ?? 'Lead no longer yours'}
          <StagePill stage={check.stage} />
          {lead && <span className="text-sm font-normal text-genie-text-secondary">{leadTypeLabel(lead.lead_type ?? 'end_customer')}</span>}
        </span>
        <span className="text-sm text-genie-text">
          <span className="font-semibold">{kwhText(goal.goal_kwh)}</span> · {inr(goal.goal_revenue)} by {dateText(goal.close_by)}
        </span>
      </div>
      <p className="text-sm text-genie-text-secondary">
        Need {kwhText(check.needKwh)}
        {dealer ? ' a month' : ''} · weighted {kwhText(check.weightedKwh)} at {check.chance} % · won so far {kwhText(check.wonKwh)} ({inr(check.wonRevenue)})
      </p>
      {goal.note && <p className="text-sm text-genie-text-secondary">Note: {goal.note}</p>}
      {check.wonKwh >= Number(goal.goal_kwh) ? <p className="text-sm font-medium text-genie-success-fg">Goal reached.</p> : next}
      {check.warnings.map((w) => (
        <p key={w} className="text-sm font-medium text-genie-warning-fg">
          {w}
        </p>
      ))}
      {editable && !draft && (
        <div className="flex flex-wrap items-center gap-x-4">
          <LinkButton onClick={() => setDraft(toGoalInput(goal))}>Change</LinkButton>
          <ConfirmButton link danger question={`Remove the goal for ${lead?.name ?? 'this lead'}?`} confirmLabel="Remove goal" disabled={busy} onConfirm={() => run(async () => { await api.removeGoal(goal.id); onRemoved(); })}>
            Remove
          </ConfirmButton>
        </div>
      )}
      {draft && (
        <div className="flex flex-col gap-3 rounded-genie-md border border-genie-border p-3">
          <GoalFields draft={draft} setDraft={setDraft} month={month} />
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

function AddGoal({ api, data, month, ownerId, goals, onAdded, onError }: { api: GoalsApi; data: Data; month: string; ownerId: string; goals: Goal[]; onAdded: (g: Goal, p: Plan) => void; onError: (m: string | null) => void }) {
  const options = plannableLeads(data.leads, ownerId, goals);
  const [draft, setDraft] = useState<GoalInput>({ lead_id: '', kwh: '', revenue: '', close_by: lastDay(month), note: '' });
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const problem = goalProblem(draft, month);
  const pick = (id: string) => {
    const lead = data.leads.find((l) => l.id === id);
    setDraft(lead ? suggestGoal(lead, data.packs, data.rates, month) : { ...draft, lead_id: '' });
  };
  const add = async () => {
    setTried(true);
    if (problem) return;
    setBusy(true);
    onError(null);
    try {
      const plan = await api.ensurePlan(month);
      const goal = await api.addGoal(cleanGoal(month, draft));
      onAdded(goal, plan);
      setDraft({ lead_id: '', kwh: '', revenue: '', close_by: lastDay(month), note: '' });
      setTried(false);
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  if (options.length === 0) return <p className="text-sm text-genie-text-secondary">Every open lead of yours has a goal this month. Add leads in Leads to plan more.</p>;
  return (
    <div className="flex flex-col gap-3 rounded-genie-md border border-genie-border p-3">
      <p className="text-sm font-medium text-genie-text">Add a goal</p>
      <Field label="Lead" className="basis-72">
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
      {draft.lead_id && <GoalFields draft={draft} setDraft={setDraft} month={month} />}
      <div>
        <button type="button" className="genie-btn-secondary" disabled={busy} onClick={add}>
          Add goal
        </button>
      </div>
      {tried && problem && <KindNotice title="Goal not added yet" next={problem} />}
    </div>
  );
}
