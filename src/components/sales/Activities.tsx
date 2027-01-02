import React, { useEffect, useMemo, useState } from 'react';
import type { Lead } from '../../lib/salesLeads/index.ts';
import type { Stage } from '../../lib/salesLeads/needs.ts';
import { STAGES } from '../../lib/salesLeads/needs.ts';
import type { Goal, GoalPlan } from '../../lib/salesGoals/index.ts';
import { PLAN_STATUS_LABELS, goalCounts } from '../../lib/salesGoals/index.ts';
import type { Order, Target } from '../../lib/salesTargets/index.ts';
import type { MeetingRow } from '../../lib/salesActivities/meeting.ts';
import { meetingRow, meetingTotal } from '../../lib/salesActivities/meeting.ts';
import { inMonth, monthEnd, thisMonth } from '../../lib/salesTargets/index.ts';
import { kwhText, sumKwh } from '../../lib/energy/index.ts';
import type { Activity, ActivityKind, Challenge, ChallengeKind, ProposedActivity, Reschedule } from '../../lib/salesActivities/index.ts';
import {
  ACTIVITY_KINDS,
  CHALLENGE_KINDS,
  activityProblem,
  challengeLabel,
  challengeProblem,
  goalsNeedingActivity,
  isAdminComment,
  isOverdue,
  kindLabel,
  nextForGoal,
  plannedOf,
  proposeActivities,
  reasonProblem,
  todayBuckets,
} from '../../lib/salesActivities/index.ts';
import { StagePill } from './LeadNeeds.tsx';
import { dateText, todayIso } from './Orders.tsx';
import { ConfirmButton, ErrorBox, Field, KindNotice, LinkButton, errorText, field, formatDateTime } from '../vehicleService/ui.tsx';
import VoiceInput from '../VoiceInput.tsx';

type Salesperson = { user_id: string; name: string };
type NewActivity = { lead_id: string; goal_id: string | null; kind: ActivityKind; title: string | null; due_on: string };

export interface ActivityWriteApi {
  addActivities(rows: NewActivity[]): Promise<Activity[]>;
  closeActivity(id: string, status: 'done' | 'cancelled', outcome: string): Promise<Activity>;
  rescheduleActivity(id: string, dueOn: string, reason: string): Promise<Activity>;
  removeActivity(id: string): Promise<void>;
}

export interface ChallengeApi {
  listChallenges(leadId?: string): Promise<Challenge[]>;
  addChallenge(row: { lead_id: string; kind: ChallengeKind; detail: string; raised: boolean }): Promise<Challenge>;
  updateChallenge(id: string, change: { raised?: true; admin_reply?: string; status?: 'resolved' }): Promise<Challenge>;
  removeChallenge(id: string): Promise<void>;
}

export interface LeadActivitiesApi extends ActivityWriteApi, ChallengeApi {
  /** KAN-262: the sales admin's comment on a lead, due today for its salesperson. */
  sendLeadComment(leadId: string, comment: string): Promise<Activity>;
  listLeadActivities(leadId: string): Promise<Activity[]>;
  listLeadReschedules(leadId: string): Promise<Reschedule[]>;
  listGoals(month: string): Promise<Goal[]>;
}

export interface TodayApi extends ActivityWriteApi, ChallengeApi {
  listLeads(): Promise<Lead[]>;
  listSalespeople(): Promise<Salesperson[]>;
  listGoals(month: string): Promise<Goal[]>;
  listOrders(from: string | null, to: string | null): Promise<Order[]>;
  listPlannedActivities(): Promise<Activity[]>;
  /** KAN-265: the daily meeting (admin): targets and plans of the month. */
  listTargets(month: string): Promise<Target[]>;
  listPlans(month: string): Promise<GoalPlan[]>;
}

function useRun(onError: (m: string | null) => void) {
  const [busy, setBusy] = useState(false);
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
  return { busy, run };
}

// ---------------------------------------------------------------- one activity

export function ActivityItem({
  api,
  activity,
  today,
  showLead,
  readOnly,
  lastReason,
  onChanged,
  onRemoved,
  onError,
}: {
  api: ActivityWriteApi;
  activity: Activity;
  today: string;
  showLead?: boolean;
  readOnly?: boolean;
  lastReason?: string | null;
  onChanged: (a: Activity) => void;
  onRemoved: () => void;
  onError: (m: string | null) => void;
}) {
  const [mode, setMode] = useState<null | 'done' | 'move' | 'cancel'>(null);
  const [text, setText] = useState('');
  const [date, setDate] = useState(activity.due_on);
  const [tried, setTried] = useState(false);
  const { busy, run } = useRun(onError);
  const a = activity;
  const comment = isAdminComment(a);
  const overdue = isOverdue(a, today);
  const problem =
    mode === 'done'
      ? reasonProblem(text, comment ? 'your reply' : 'the outcome')
      : mode === 'cancel'
        ? reasonProblem(text, 'why it is cancelled')
        : mode === 'move'
          ? (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date === a.due_on ? 'Choose a new date.' : reasonProblem(text, 'why it moves'))
          : null;
  const open = (m: 'done' | 'move' | 'cancel') => {
    setMode(m);
    setText('');
    setDate(a.due_on);
    setTried(false);
  };
  const save = () => {
    setTried(true);
    if (problem || !mode) return;
    void run(async () => {
      onChanged(mode === 'move' ? await api.rescheduleActivity(a.id, date, text.trim()) : await api.closeActivity(a.id, mode === 'done' ? 'done' : 'cancelled', text.trim()));
      setMode(null);
    });
  };
  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="font-medium text-genie-text">
          {kindLabel(a.kind)}
          {a.title ? <span className="font-normal text-genie-text-secondary"> · {a.title}</span> : null}
        </span>
        <span className={`text-sm ${overdue ? 'font-semibold text-genie-warning-fg' : 'text-genie-text-secondary'}`}>
          {a.status === 'planned' ? (overdue ? `Overdue since ${dateText(a.due_on)}` : dateText(a.due_on)) : `${a.status === 'done' ? 'Done' : 'Cancelled'} ${formatDateTime(a.closed_at)}`}
        </span>
      </div>
      {showLead && (
        <p className="flex flex-wrap items-center gap-x-3 text-sm text-genie-text-secondary">
          {a.lead_name ?? 'Lead'}
          {a.lead_phone && (
            <a className="inline-flex min-h-12 items-center text-genie-primary hover:underline" href={`tel:${a.lead_phone}`}>
              Call {a.lead_phone}
            </a>
          )}
        </p>
      )}
      {comment && a.comment && <p className="whitespace-pre-wrap rounded-genie-md border border-genie-info-border bg-genie-info-bg px-3 py-2 text-sm text-genie-text">{a.comment}</p>}
      {a.outcome && <p className="text-sm text-genie-text-secondary">{a.status === 'done' ? (comment ? 'Reply' : 'Outcome') : 'Reason'}: {a.outcome}</p>}
      {a.reschedules > 0 && (
        <p className="text-sm text-genie-text-secondary">
          Moved {a.reschedules} {a.reschedules === 1 ? 'time' : 'times'}
          {lastReason ? ` · last: ${lastReason}` : ''}
        </p>
      )}
      {!readOnly && a.status === 'planned' && !mode && (
        <div className="flex flex-wrap items-center gap-x-4">
          <LinkButton onClick={() => open('done')}>{comment ? 'Reply' : 'Done'}</LinkButton>
          <LinkButton onClick={() => open('move')}>Move date</LinkButton>
          {!comment && <LinkButton onClick={() => open('cancel')}>Cancel</LinkButton>}
          {a.reschedules === 0 && !comment && (
            <ConfirmButton link danger question={`Remove ${kindLabel(a.kind).toLowerCase()} on ${dateText(a.due_on)}?`} confirmLabel="Remove" disabled={busy} onConfirm={() => run(async () => { await api.removeActivity(a.id); onRemoved(); })}>
              Remove
            </ConfirmButton>
          )}
        </div>
      )}
      {mode && (
        <div className="flex flex-col gap-3 rounded-genie-md border border-genie-border p-3">
          <div className="flex flex-wrap items-end gap-3">
            {mode === 'move' && (
              <Field label="New date" className="basis-44">
                <input className={field} type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} />
              </Field>
            )}
            <Field label={mode === 'done' ? (comment ? 'Your reply' : 'Outcome') : mode === 'move' ? 'Why it moves' : 'Why it is cancelled'} className="basis-64 grow">
              <VoiceInput voiceLabel="Outcome or reason" maxLength={300} autoComplete="off" value={text} placeholder={mode === 'done' ? (comment ? 'What you did about it' : 'What happened, what is next') : ''} onValueChange={(v) => setText(v)} />
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="genie-btn-secondary" disabled={busy} onClick={save}>
              {mode === 'done' ? (comment ? 'Send reply' : 'Mark done') : mode === 'move' ? 'Move' : 'Cancel activity'}
            </button>
            <LinkButton onClick={() => setMode(null)}>Back</LinkButton>
          </div>
          {tried && problem && <KindNotice title="Not saved yet" next={problem} />}
        </div>
      )}
    </li>
  );
}

// ---------------------------------------------------------------- standard activities for a goal

export function ProposePlan({
  api,
  lead,
  goal,
  planned,
  today,
  onAdded,
  onClose,
  onError,
}: {
  api: ActivityWriteApi;
  lead: { id: string; stage?: Stage };
  goal: Pick<Goal, 'id' | 'close_by'> | null;
  planned: Activity[];
  today: string;
  onAdded: (rows: Activity[]) => void;
  onClose?: () => void;
  onError: (m: string | null) => void;
}) {
  const closeBy = goal?.close_by ?? monthEnd(thisMonth());
  const [rows, setRows] = useState<ProposedActivity[]>(() => proposeActivities(lead.stage ?? 'lead', closeBy, today, planned));
  const { busy, run } = useRun(onError);
  const taken = rows.filter((r) => r.take);
  if (rows.length === 0) return <p className="text-sm text-genie-text-secondary">The lead is lost: no activities to propose.</p>;
  const set = (i: number, p: Partial<ProposedActivity>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  return (
    <div className="flex flex-col gap-2 rounded-genie-md border border-genie-border p-3">
      <p className="text-sm font-medium text-genie-text">Standard activities for this stage{goal ? `, worked back from ${dateText(goal.close_by)}` : ''}</p>
      <ul className="flex flex-col">
        {rows.map((r, i) => (
          <li key={r.kind} className="flex flex-wrap items-center justify-between gap-x-3">
            <label className="flex min-h-12 cursor-pointer items-center gap-3">
              <input type="checkbox" className="h-5 w-5 shrink-0 accent-genie-primary" checked={r.take} onChange={() => set(i, { take: !r.take })} />
              <span className="text-sm text-genie-text">{kindLabel(r.kind)}</span>
            </label>
            <input aria-label={`Date for ${kindLabel(r.kind)}`} className={`${field} w-44`} type="date" min={today} value={r.due_on} onChange={(e) => set(i, { due_on: e.target.value })} />
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="genie-btn-secondary"
          disabled={busy || taken.length === 0 || taken.some((r) => !r.due_on)}
          onClick={() =>
            run(async () => {
              onAdded(await api.addActivities(taken.map((r) => ({ lead_id: lead.id, goal_id: goal?.id ?? null, kind: r.kind, title: null, due_on: r.due_on }))));
              onClose?.();
            })
          }
        >
          Add {taken.length} {taken.length === 1 ? 'activity' : 'activities'}
        </button>
        {onClose && <LinkButton onClick={onClose}>Back</LinkButton>}
      </div>
    </div>
  );
}

/** Next activity line for a goal, with a way to plan the standard ones (Plan my month). */
export function GoalNext({ api, goal, lead, activities, today, editable, onAdded, onError }: { api: ActivityWriteApi; goal: Goal; lead: Lead | undefined; activities: Activity[]; today: string; editable: boolean; onAdded: (rows: Activity[]) => void; onError: (m: string | null) => void }) {
  const [planning, setPlanning] = useState(false);
  const next = nextForGoal(goal, activities, today);
  return (
    <div className="flex flex-col gap-2">
      {next.state === 'none' ? (
        <p className="text-sm font-medium text-genie-warning-fg">No next activity planned.</p>
      ) : (
        <p className={`text-sm ${next.state === 'overdue' ? 'font-medium text-genie-warning-fg' : 'text-genie-text-secondary'}`}>
          Next: {kindLabel(next.next.kind)} {next.state === 'overdue' ? `overdue since ${dateText(next.next.due_on)}` : `on ${dateText(next.next.due_on)}`}
        </p>
      )}
      {editable && lead && !planning && (
        <div>
          <LinkButton onClick={() => setPlanning(true)}>Plan activities</LinkButton>
        </div>
      )}
      {planning && lead && (
        <ProposePlan api={api} lead={lead} goal={goal} planned={activities.filter((a) => a.lead_id === lead.id)} today={today} onAdded={onAdded} onClose={() => setPlanning(false)} onError={onError} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- lead page: activities

export function LeadActivitiesCard({
  api,
  lead,
  ownerName,
  onError,
}: {
  api: LeadActivitiesApi;
  lead: Lead;
  /** KAN-262: set when the sales admin looks at another salesperson's lead: they comment, the salesperson acts. */
  ownerName?: string | null;
  onError: (m: string | null) => void;
}) {
  const today = todayIso();
  const viewer = !!ownerName;
  const [comment, setComment] = useState('');
  const [commentTried, setCommentTried] = useState(false);
  const [acts, setActs] = useState<Activity[] | null>(null);
  const [moves, setMoves] = useState<Reschedule[]>([]);
  const [goal, setGoal] = useState<Goal | null>(null);
  const [adding, setAdding] = useState<null | 'one' | 'plan'>(null);
  const [draft, setDraft] = useState({ kind: 'call', due_on: today, title: '' });
  const [tried, setTried] = useState(false);
  const { busy, run } = useRun(onError);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [a, m, g] = await Promise.all([api.listLeadActivities(lead.id), api.listLeadReschedules(lead.id), api.listGoals(thisMonth())]);
        if (!cancelled) {
          setActs(a);
          setMoves(m);
          setGoal(g.find((x) => x.lead_id === lead.id && x.owner_id === lead.owner_id) ?? null);
        }
      } catch (e) {
        if (!cancelled) onError(errorText(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api, lead.id, lead.owner_id, onError]);

  const lastReason = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of moves) if (!m.has(r.activity_id)) m.set(r.activity_id, r.reason);
    return m;
  }, [moves]);

  if (!acts) return null;
  const planned = plannedOf(acts);
  const steps = planned.filter((a) => !isAdminComment(a));
  const closed = acts.filter((a) => a.status !== 'planned');
  const problem = activityProblem(draft);
  const commentProblem = reasonProblem(comment, 'the comment', 500);
  const send = () => {
    setCommentTried(true);
    if (commentProblem) return;
    void run(async () => {
      const a = await api.sendLeadComment(lead.id, comment.trim());
      setActs([...acts, a]);
      setComment('');
      setCommentTried(false);
    });
  };
  const replace = (a: Activity) => setActs(acts.map((x) => (x.id === a.id ? a : x)));
  const reloadMoves = () => void api.listLeadReschedules(lead.id).then(setMoves, () => undefined);
  const add = () => {
    setTried(true);
    if (problem) return;
    void run(async () => {
      const rows = await api.addActivities([{ lead_id: lead.id, goal_id: goal?.id ?? null, kind: draft.kind as ActivityKind, title: draft.title.trim() || null, due_on: draft.due_on }]);
      setActs([...acts, ...rows]);
      setDraft({ kind: 'call', due_on: today, title: '' });
      setTried(false);
      setAdding(null);
    });
  };
  const item = (a: Activity) => (
    <ActivityItem
      key={a.id}
      api={api}
      activity={a}
      today={today}
      readOnly={viewer}
      lastReason={lastReason.get(a.id)}
      onChanged={(x) => {
        replace(x);
        if (x.reschedules !== a.reschedules) reloadMoves();
      }}
      onRemoved={() => setActs(acts.filter((x) => x.id !== a.id))}
      onError={onError}
    />
  );

  return (
    <section className="genie-card">
      <div>
        <h3 className="genie-card-title">Activities</h3>
        <p className="text-xs text-genie-text-secondary">
          {goal ? `Goal this month: ${kwhText(goal.goal_kwh)} by ${dateText(goal.close_by)}. ` : ''}Every open lead needs a next activity.
        </p>
      </div>
      {viewer && (
        <div className="flex flex-col gap-3 rounded-genie-md border border-genie-border p-3">
          <Field label={`Comment to ${ownerName}`} className="w-full">
            <VoiceInput voiceLabel="Comment" maxLength={500} autoComplete="off" placeholder="What to do on this lead" value={comment} onValueChange={(v) => setComment(v)} />
          </Field>
          <p className="text-xs text-genie-text-secondary">It goes to {ownerName}'s activities, due today; overdue if not answered today. {ownerName} closes it with a reply.</p>
          <div>
            <button type="button" className="genie-btn-secondary" disabled={busy} onClick={send}>
              Send to {ownerName}
            </button>
          </div>
          {commentTried && commentProblem && <KindNotice title="Not sent yet" next={commentProblem} />}
        </div>
      )}
      {steps.length === 0 && (
        <KindNotice title="No next activity planned" next={viewer ? `${ownerName} has no next step on this lead.` : 'Plan the standard activities for this stage, or add one.'} />
      )}
      {planned.length > 0 && <ul className="flex flex-col divide-y divide-genie-border">{planned.map(item)}</ul>}
      {!viewer && adding === null && (
        <div className="flex flex-wrap items-center gap-x-4">
          <LinkButton onClick={() => setAdding('plan')}>Plan standard activities</LinkButton>
          <LinkButton onClick={() => setAdding('one')}>Add an activity</LinkButton>
        </div>
      )}
      {adding === 'plan' && <ProposePlan api={api} lead={lead} goal={goal} planned={acts} today={today} onAdded={(rows) => setActs([...acts, ...rows])} onClose={() => setAdding(null)} onError={onError} />}
      {adding === 'one' && (
        <div className="flex flex-col gap-3 rounded-genie-md border border-genie-border p-3">
          <div className="flex flex-wrap items-end gap-3">
            <Field label="What" className="basis-48">
              <select className={field} value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value })}>
                {ACTIVITY_KINDS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Date" className="basis-44">
              <input className={field} type="date" min={today} value={draft.due_on} onChange={(e) => setDraft({ ...draft, due_on: e.target.value })} />
            </Field>
            <Field label="Note (optional)" className="basis-56 grow">
              <VoiceInput voiceLabel="Title" english maxLength={120} autoComplete="off" value={draft.title} onValueChange={(v) => setDraft({ ...draft, title: v })} />
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="genie-btn-secondary" disabled={busy} onClick={add}>
              Add activity
            </button>
            <LinkButton onClick={() => setAdding(null)}>Back</LinkButton>
          </div>
          {tried && problem && <KindNotice title="Not added yet" next={problem} />}
        </div>
      )}
      {closed.length > 0 && (
        <details>
          <summary className="flex min-h-12 cursor-pointer items-center text-sm font-medium text-genie-primary">Done and cancelled ({closed.length})</summary>
          <ul className="flex flex-col divide-y divide-genie-border">{closed.map(item)}</ul>
        </details>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- challenges

export function ChallengeItem({ api, challenge, isAdmin, mine, showLead, firstReplyElsewhere, onChanged, onRemoved, onError }: { api: ChallengeApi; challenge: Challenge; isAdmin: boolean; mine: boolean; showLead?: boolean; /** KAN-264: the first reply is given in "Waiting for your reply" */ firstReplyElsewhere?: boolean; onChanged: (c: Challenge) => void; onRemoved: () => void; onError: (m: string | null) => void }) {
  const c = challenge;
  // KAN-264: the reply box is empty and shows for a challenge waiting for a reply, or after "Change reply"
  const [reply, setReply] = useState('');
  const [changing, setChanging] = useState(false);
  const { busy, run } = useRun(onError);
  const update = (change: Parameters<ChallengeApi['updateChallenge']>[1]) => run(async () => onChanged(await api.updateChallenge(c.id, change)));
  const sendReply = () =>
    run(async () => {
      const x = await api.updateChallenge(c.id, { admin_reply: reply.trim() });
      setReply('');
      setChanging(false);
      onChanged(x);
    });
  const replying = c.status === 'open' && isAdmin && c.raised && (c.admin_reply ? changing : !firstReplyElsewhere);
  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="font-medium text-genie-text">
          {challengeLabel(c.kind)}
          {showLead && c.lead_name ? <span className="font-normal text-genie-text-secondary"> · {c.lead_name}</span> : null}
        </span>
        <span className="text-sm text-genie-text-secondary">
          {c.status === 'resolved' ? `Resolved ${formatDateTime(c.resolved_at)}` : c.raised ? `Raised ${formatDateTime(c.raised_at)}` : `Noted ${formatDateTime(c.created_at)}`}
        </span>
      </div>
      <p className="text-sm text-genie-text">{c.detail}</p>
      {c.admin_reply && <p className="text-sm text-genie-text-secondary">Admin: {c.admin_reply}</p>}
      {replying && (
        <div className="flex flex-wrap items-end gap-3">
          <Field label={c.admin_reply ? 'New reply' : 'Your reply'} className="basis-64 grow">
            <VoiceInput voiceLabel="Reply" maxLength={500} autoComplete="off" value={reply} onValueChange={(v) => setReply(v)} />
          </Field>
          <button type="button" className="genie-btn-secondary" disabled={busy || !reply.trim() || reply.trim() === (c.admin_reply ?? '')} onClick={sendReply}>
            Send reply
          </button>
          {changing && <LinkButton onClick={() => { setChanging(false); setReply(''); }}>Back</LinkButton>}
        </div>
      )}
      {c.status === 'open' && (mine || isAdmin) && (
        <div className="flex flex-wrap items-center gap-x-4">
          {isAdmin && c.raised && c.admin_reply && !changing && <LinkButton onClick={() => setChanging(true)}>Change reply</LinkButton>}
          {mine && !c.raised && <LinkButton onClick={() => update({ raised: true })}>Raise to the admin</LinkButton>}
          <LinkButton onClick={() => update({ status: 'resolved' })}>Mark resolved</LinkButton>
          {mine && !c.raised && (
            <ConfirmButton link danger question="Remove this challenge?" confirmLabel="Remove" disabled={busy} onConfirm={() => run(async () => { await api.removeChallenge(c.id); onRemoved(); })}>
              Remove
            </ConfirmButton>
          )}
        </div>
      )}
    </li>
  );
}

export function LeadChallengesCard({ api, lead, isAdmin, me, onError }: { api: ChallengeApi; lead: Lead; isAdmin: boolean; me: string; onError: (m: string | null) => void }) {
  const [list, setList] = useState<Challenge[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ kind: 'price' as ChallengeKind, detail: '', raised: false });
  const [tried, setTried] = useState(false);
  const { busy, run } = useRun(onError);
  const mine = lead.owner_id === me;
  useEffect(() => {
    let cancelled = false;
    api.listChallenges(lead.id).then(
      (l) => !cancelled && setList(l),
      (e) => !cancelled && onError(errorText(e))
    );
    return () => {
      cancelled = true;
    };
  }, [api, lead.id, onError]);
  if (!list) return null;
  const problem = challengeProblem(draft);
  const add = () => {
    setTried(true);
    if (problem) return;
    void run(async () => {
      const c = await api.addChallenge({ lead_id: lead.id, kind: draft.kind, detail: draft.detail.trim(), raised: draft.raised });
      setList([c, ...list]);
      setDraft({ kind: 'price', detail: '', raised: false });
      setTried(false);
      setAdding(false);
    });
  };
  return (
    <section className="genie-card">
      <div>
        <h3 className="genie-card-title">Challenges</h3>
        <p className="text-xs text-genie-text-secondary">What stands in the way of the order. Raise it to the admin when you need help.</p>
      </div>
      {list.length === 0 ? <p className="text-sm text-genie-text-secondary">None noted.</p> : (
        <ul className="flex flex-col divide-y divide-genie-border">
          {list.map((c) => (
            <ChallengeItem key={c.id} api={api} challenge={c} isAdmin={isAdmin} mine={mine} onChanged={(x) => setList(list.map((y) => (y.id === x.id ? x : y)))} onRemoved={() => setList(list.filter((y) => y.id !== c.id))} onError={onError} />
          ))}
        </ul>
      )}
      {mine && !adding && (
        <div>
          <LinkButton onClick={() => setAdding(true)}>Note a challenge</LinkButton>
        </div>
      )}
      {mine && adding && (
        <div className="flex flex-col gap-3 rounded-genie-md border border-genie-border p-3">
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Kind" className="basis-40">
              <select className={field} value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as ChallengeKind })}>
                {CHALLENGE_KINDS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="What is it" className="basis-64 grow">
              <VoiceInput voiceLabel="Challenge" maxLength={500} autoComplete="off" placeholder="For example: competitor quotes 9.5 per Wh" value={draft.detail} onValueChange={(v) => setDraft({ ...draft, detail: v })} />
            </Field>
          </div>
          <label className="flex min-h-12 cursor-pointer items-center gap-3">
            <input type="checkbox" className="h-5 w-5 shrink-0 accent-genie-primary" checked={draft.raised} onChange={() => setDraft({ ...draft, raised: !draft.raised })} />
            <span className="text-sm text-genie-text">Raise to the admin now</span>
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="genie-btn-secondary" disabled={busy} onClick={add}>
              Save challenge
            </button>
            <LinkButton onClick={() => setAdding(false)}>Back</LinkButton>
          </div>
          {tried && problem && <KindNotice title="Not saved yet" next={problem} />}
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- Today

interface TodayData {
  acts: Activity[];
  leads: Lead[];
  goals: Goal[];
  orders: Order[];
  challenges: Challenge[];
  people: Salesperson[];
  targets: Target[];
  plans: GoalPlan[];
}

/** Goal reached: orders on the lead this month by the goal's salesperson cover the goal kWh. */
const reachedBy = (orders: Order[]) => (g: Goal) => sumKwh(orders.filter((o) => o.lead_id === g.lead_id && o.owner_id === g.owner_id && inMonth(o.order_date, g.month)).map((o) => Number(o.kwh))) >= Number(g.goal_kwh);

/**
 * KAN-147: Today. A salesperson sees overdue, today's and this week's activities, goals needing a next activity and
 * open challenges; the admin sees challenges raised and, per salesperson, what is overdue or unplanned.
 */
export default function Today({ api, me, isAdmin, /** UI audit */ today: fixedToday }: { api: TodayApi; me: { id: string; name: string }; isAdmin: boolean; today?: string }) {
  const today = fixedToday ?? todayIso();
  const month = thisMonth();
  const [data, setData] = useState<TodayData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [acts, leads, goals, orders, challenges, people, targets, plans] = await Promise.all([
          api.listPlannedActivities(),
          api.listLeads(),
          api.listGoals(month),
          api.listOrders(month, monthEnd(month)),
          api.listChallenges(),
          isAdmin ? api.listSalespeople() : Promise.resolve([] as Salesperson[]),
          isAdmin ? api.listTargets(month) : Promise.resolve([] as Target[]),
          isAdmin ? api.listPlans(month) : Promise.resolve([] as GoalPlan[]),
        ]);
        if (!cancelled) setData({ acts, leads, goals, orders, challenges, people, targets, plans });
      } catch (e) {
        if (!cancelled) setError(errorText(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api, isAdmin, month]);

  const patch = (p: Partial<TodayData>) => setData((d) => (d ? { ...d, ...p } : d));

  return (
    <div className="flex flex-col gap-4">
      <ErrorBox message={error} />
      {!data ? (
        <p className="text-sm text-genie-text-secondary">Loading…</p>
      ) : isAdmin ? (
        <TeamToday api={api} data={data} today={today} onChallenges={(challenges) => patch({ challenges })} onError={setError} />
      ) : (
        <MyToday api={api} data={data} me={me.id} today={today} onActs={(acts) => patch({ acts })} onChallenges={(challenges) => patch({ challenges })} onError={setError} />
      )}
    </div>
  );
}

function ActivityList({ api, title, acts, all, today, empty, onActs, onError, readOnly }: { api: ActivityWriteApi; title: string; acts: Activity[]; all: Activity[]; today: string; empty?: string; onActs: (a: Activity[]) => void; onError: (m: string | null) => void; readOnly?: boolean }) {
  if (acts.length === 0 && !empty) return null;
  return (
    <section className="genie-card">
      <h3 className="genie-card-title">
        {title} ({acts.length})
      </h3>
      {acts.length === 0 ? (
        <p className="text-sm text-genie-text-secondary">{empty}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-genie-border">
          {acts.map((a) => (
            <ActivityItem
              key={a.id}
              api={api}
              activity={a}
              today={today}
              showLead
              readOnly={readOnly}
              onChanged={(x) => onActs(all.map((y) => (y.id === x.id ? x : y)).filter((y) => y.status === 'planned'))}
              onRemoved={() => onActs(all.filter((y) => y.id !== a.id))}
              onError={onError}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function MyToday({ api, data, me, today, onActs, onChallenges, onError }: { api: TodayApi; data: TodayData; me: string; today: string; onActs: (a: Activity[]) => void; onChallenges: (c: Challenge[]) => void; onError: (m: string | null) => void }) {
  const mine = data.acts.filter((a) => a.owner_id === me);
  const b = todayBuckets(mine, today);
  const leads = new Map(data.leads.map((l) => [l.id, l]));
  const needing = goalsNeedingActivity(data.goals.filter((g) => g.owner_id === me && goalCounts(g)), mine, today, reachedBy(data.orders));
  const open = data.challenges.filter((c) => c.owner_id === me && c.status === 'open');
  return (
    <>
      <section className="genie-card">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ['Overdue', b.overdue.length],
            ['Today', b.today.length],
            ['Next 7 days', b.week.length],
            ['Goals to plan', needing.length],
          ].map(([label, n]) => (
            <div key={label as string} className="genie-kpi">
              <p className="text-sm font-medium text-genie-text-secondary">{label}</p>
              <p className={`text-[28px] font-semibold ${(label === 'Overdue' || label === 'Goals to plan') && Number(n) > 0 ? 'text-genie-warning-fg' : 'text-genie-text'}`}>{n}</p>
            </div>
          ))}
        </div>
      </section>
      <ActivityList api={api} title="Overdue" acts={b.overdue} all={data.acts} today={today} onActs={onActs} onError={onError} />
      <ActivityList api={api} title="Today" acts={b.today} all={data.acts} today={today} empty="Nothing planned for today." onActs={onActs} onError={onError} />
      <ActivityList api={api} title="Next 7 days" acts={b.week} all={data.acts} today={today} empty="Nothing planned this week." onActs={onActs} onError={onError} />
      {needing.length > 0 && (
        <section className="genie-card">
          <div>
            <h3 className="genie-card-title">Goals needing a next activity ({needing.length})</h3>
            <p className="text-xs text-genie-text-secondary">Every open goal needs a next step with a date.</p>
          </div>
          <ul className="flex flex-col divide-y divide-genie-border">
            {needing.map(({ goal }) => {
              const lead = leads.get(goal.lead_id);
              return (
                <li key={goal.id} className="flex flex-col gap-2 py-3">
                  <span className="flex flex-wrap items-center gap-2 font-medium text-genie-text">
                    {lead?.name ?? 'Lead'}
                    {lead && <StagePill stage={lead.stage ?? 'lead'} />}
                    <span className="text-sm font-normal text-genie-text-secondary">
                      {kwhText(goal.goal_kwh)} by {dateText(goal.close_by)}
                    </span>
                  </span>
                  <GoalNext api={api} goal={goal} lead={lead} activities={mine} today={today} editable onAdded={(rows) => onActs([...data.acts, ...rows])} onError={onError} />
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <section className="genie-card">
        <h3 className="genie-card-title">Open challenges ({open.length})</h3>
        {open.length === 0 ? (
          <p className="text-sm text-genie-text-secondary">None. Note one on the lead page when something stands in the way.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-genie-border">
            {open.map((c) => (
              <ChallengeItem
                key={c.id}
                api={api}
                challenge={c}
                isAdmin={false}
                mine
                showLead
                onChanged={(x) => onChallenges(data.challenges.map((y) => (y.id === x.id ? x : y)).filter((y) => y.status === 'open'))}
                onRemoved={() => onChallenges(data.challenges.filter((y) => y.id !== c.id))}
                onError={onError}
              />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function TeamToday({ api, data, today, onChallenges, onError }: { api: TodayApi; data: TodayData; today: string; onChallenges: (c: Challenge[]) => void; onError: (m: string | null) => void }) {
  const raised = data.challenges.filter((c) => c.raised && c.status === 'open');
  // KAN-264: only the challenges still waiting for a reply; a replied one leaves this list
  const waitingList = raised.filter((c) => !c.admin_reply);
  const names = new Map(data.people.map((p) => [p.user_id, p.name]));
  return (
    <>
      <section className="genie-card">
        <div>
          <h3 className="genie-card-title">Waiting for your reply ({waitingList.length})</h3>
          <p className="text-xs text-genie-text-secondary">Challenges raised to you. Once replied, they move to the challenges list below.</p>
        </div>
        {waitingList.length === 0 ? (
          <p className="text-sm text-genie-text-secondary">All replied.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-genie-border">
            {waitingList.map((c) => (
              <ChallengeItem
                key={c.id}
                api={api}
                challenge={{ ...c, lead_name: `${c.lead_name ?? 'Lead'} (${names.get(c.owner_id) ?? 'salesperson'})` }}
                isAdmin
                mine={false}
                showLead
                onChanged={(x) => onChallenges(data.challenges.map((y) => (y.id === x.id ? x : y)).filter((y) => y.status === 'open'))}
                onRemoved={() => onChallenges(data.challenges.filter((y) => y.id !== c.id))}
                onError={onError}
              />
            ))}
          </ul>
        )}
      </section>
      <MeetingPeople api={api} data={data} today={today} onError={onError} />
      <MeetingChallenges api={api} data={data} today={today} names={names} onChallenges={onChallenges} onError={onError} />
    </>
  );
}

// ---------------------------------------------------------------- KAN-265: the daily meeting, by salesperson

const money0 = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

function Bar({ value, of }: { value: number; of: number }) {
  const pct = of > 0 ? Math.min(100, Math.round((value / of) * 100)) : 0;
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-genie-muted" role="img" aria-label={`${pct} % of the target`}>
      <div className="h-full rounded-full bg-genie-primary" style={{ width: `${pct}%` }} />
    </div>
  );
}

function TargetLines({ r }: { r: Pick<MeetingRow, 'targetKwh' | 'targetRevenue' | 'goalKwh' | 'goals' | 'actualKwh' | 'actualRevenue' | 'gapKwh' | 'gapRevenue'> }) {
  if (r.targetKwh === null)
    return (
      <p className="text-sm text-genie-text-secondary">
        No target this month · goals {kwhText(r.goalKwh)} ({r.goals}) · actual {kwhText(r.actualKwh)}, {money0(r.actualRevenue)}
      </p>
    );
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm text-genie-text">
        Target <span className="font-semibold">{kwhText(r.targetKwh)}</span> · goals {kwhText(r.goalKwh)} ({r.goals}) · actual <span className="font-semibold">{kwhText(r.actualKwh)}</span> ·{' '}
        <span className={r.gapKwh ? 'font-semibold text-genie-warning-fg' : 'font-semibold text-genie-success-fg'}>{r.gapKwh ? `gap ${kwhText(r.gapKwh)}` : 'target reached'}</span>
      </p>
      <Bar value={r.actualKwh} of={r.targetKwh} />
      <p className="text-xs text-genie-text-secondary">
        Revenue: target {money0(r.targetRevenue ?? 0)} · actual {money0(r.actualRevenue)} · gap {money0(r.gapRevenue ?? 0)} (before GST)
      </p>
    </div>
  );
}

const stageLine = (st: Record<Stage, number>) =>
  STAGES.filter((s) => st[s.id] > 0)
    .map((s) => `${s.label} ${st[s.id]}`)
    .join(' · ') || 'No leads';

function MeetingPeople({ api, data, today, onError }: { api: TodayApi; data: TodayData; today: string; onError: (m: string | null) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const month = thisMonth();
  const reached = reachedBy(data.orders);
  const leads = new Map(data.leads.map((l) => [l.id, l]));
  const rows = data.people.map((p) => {
    const acts = data.acts.filter((a) => a.owner_id === p.user_id);
    return {
      row: meetingRow(p, month, data),
      b: todayBuckets(acts, today),
      needing: goalsNeedingActivity(data.goals.filter((g) => g.owner_id === p.user_id && goalCounts(g)), acts, today, reached),
    };
  });
  const total = meetingTotal(rows.map((r) => r.row));
  return (
    <section className="genie-card">
      <div>
        <h3 className="genie-card-title">Daily meeting: by salesperson</h3>
        <p className="text-xs text-genie-text-secondary">This month's target, goals set, actual (orders won) and the gap; leads by stage and open leads without a next activity. Tap a name for the detail.</p>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-genie-text-secondary">No salespeople yet.</p>
      ) : (
        <>
          <div className="flex flex-col gap-1 rounded-genie-md border border-genie-border p-3">
            <p className="text-sm font-semibold text-genie-text">Team</p>
            <TargetLines r={total} />
            <p className="text-sm text-genie-text-secondary">
              {total.openLeads} open leads · <span className={total.noActivity ? 'font-semibold text-genie-warning-fg' : ''}>{total.noActivity} without a next activity</span>
            </p>
            <p className="text-xs text-genie-text-secondary">{stageLine(total.stages)}</p>
          </div>
          <ul className="flex flex-col divide-y divide-genie-border">
            {rows.map(({ row: r, b, needing }) => (
              <li key={r.ownerId} className="flex flex-col gap-2 py-3">
                <button type="button" className="flex min-h-12 w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 text-left hover:bg-genie-muted" aria-expanded={open === r.ownerId} onClick={() => setOpen(open === r.ownerId ? null : r.ownerId)}>
                  <span className="font-medium text-genie-text">
                    {r.name}
                    <span className="font-normal text-genie-text-secondary"> · plan {r.planStatus ? PLAN_STATUS_LABELS[r.planStatus].toLowerCase() : 'not started'}</span>
                  </span>
                  <span className="text-sm text-genie-text-secondary">{open === r.ownerId ? 'Hide ‹' : 'Detail ›'}</span>
                </button>
                <TargetLines r={r} />
                <p className="text-sm text-genie-text-secondary">
                  {r.openLeads} open leads · <span className={r.noActivity ? 'font-semibold text-genie-warning-fg' : ''}>{r.noActivity} without a next activity</span> ·{' '}
                  <span className={b.overdue.length ? 'font-semibold text-genie-warning-fg' : ''}>{b.overdue.length} overdue</span> · {b.today.length} today
                </p>
                <p className="text-xs text-genie-text-secondary">{stageLine(r.stages)}</p>
                {open === r.ownerId && (
                  <div className="flex flex-col gap-2 rounded-genie-md border border-genie-border p-3">
                    {r.noActivityLeads.length > 0 && (
                      <div>
                        <p className="text-sm font-medium text-genie-text">Open leads without a next activity</p>
                        <p className="text-sm text-genie-text-secondary">{r.noActivityLeads.map((l) => `${l.name} (${(l.stage ?? 'lead').replace('_', ' ')})`).join(', ')}</p>
                      </div>
                    )}
                    {b.overdue.length > 0 && (
                      <ul className="flex flex-col divide-y divide-genie-border">
                        {b.overdue.map((a) => (
                          <ActivityItem key={a.id} api={api} activity={a} today={today} showLead readOnly onChanged={() => undefined} onRemoved={() => undefined} onError={onError} />
                        ))}
                      </ul>
                    )}
                    {needing.map(({ goal, next }) => (
                      <p key={goal.id} className="text-sm text-genie-warning-fg">
                        {leads.get(goal.lead_id)?.name ?? 'Lead'}: goal {kwhText(goal.goal_kwh)} by {dateText(goal.close_by)} · {next.state === 'none' ? 'no next activity' : `next overdue since ${dateText(next.next.due_on)}`}
                      </p>
                    ))}
                    {r.noActivityLeads.length === 0 && b.overdue.length === 0 && needing.length === 0 && <p className="text-sm text-genie-text-secondary">Nothing overdue; every open lead and goal has a next activity.</p>}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- KAN-264 / KAN-265: challenges for the daily meeting

const daysOpen = (createdAt: string, today: string): number =>
  Math.max(0, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${todayIso(new Date(createdAt))}T00:00:00Z`)) / 86400000));

/** Every open challenge of the team, by salesperson, oldest first; filter by kind and salesperson; can be minimised. */
function MeetingChallenges({
  api,
  data,
  today,
  names,
  onChallenges,
  onError,
}: {
  api: ChallengeApi;
  data: TodayData;
  today: string;
  names: Map<string, string>;
  onChallenges: (c: Challenge[]) => void;
  onError: (m: string | null) => void;
}) {
  const [shown, setShown] = useState(true);
  const [kind, setKind] = useState<ChallengeKind | ''>('');
  const [who, setWho] = useState('');
  const all = data.challenges.filter((c) => c.status === 'open').sort((a, b) => a.created_at.localeCompare(b.created_at));
  const byWho = all.filter((c) => !who || c.owner_id === who);
  const open = byWho.filter((c) => !kind || c.kind === kind);
  const kinds = CHALLENGE_KINDS.map((k) => ({ ...k, n: byWho.filter((c) => c.kind === k.id).length })).filter((k) => k.n > 0 || k.id === kind);
  const people = [...new Set(all.map((c) => c.owner_id))].sort((a, b) => (names.get(a) ?? '').localeCompare(names.get(b) ?? ''));
  const owners = people.filter((o) => open.some((c) => c.owner_id === o));
  return (
    <section className="genie-card">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="genie-card-title">Open challenges ({all.length})</h3>
          <p className="text-xs text-genie-text-secondary">Every open challenge of the team, by salesperson, oldest first. Mark it resolved once it no longer stands in the way.</p>
        </div>
        <button type="button" className="genie-btn-secondary" aria-expanded={shown} onClick={() => setShown(!shown)}>
          {shown ? 'Minimise' : 'Show'}
        </button>
      </div>
      {shown && all.length === 0 && <p className="text-sm text-genie-text-secondary">No open challenges.</p>}
      {shown && all.length > 0 && (
        <>
          <Field label="Salesperson" className="w-full max-w-xs">
            <select className={field} value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="">Everyone ({all.length})</option>
              {people.map((o) => (
                <option key={o} value={o}>
                  {names.get(o) ?? 'Salesperson'} ({all.filter((c) => c.owner_id === o).length})
                </option>
              ))}
            </select>
          </Field>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Challenge type">
            <button type="button" className={kind === '' ? 'genie-choice-selected' : 'genie-choice'} aria-pressed={kind === ''} onClick={() => setKind('')}>
              All types ({byWho.length})
            </button>
            {kinds.map((k) => (
              <button key={k.id} type="button" className={kind === k.id ? 'genie-choice-selected' : 'genie-choice'} aria-pressed={kind === k.id} onClick={() => setKind(kind === k.id ? '' : k.id)}>
                {k.label} ({k.n})
              </button>
            ))}
          </div>
          {open.length === 0 && <p className="text-sm text-genie-text-secondary">No open challenges with this filter.</p>}
          {owners.map((o) => {
            const list = open.filter((c) => c.owner_id === o);
            return (
              <div key={o} className="flex flex-col">
                <p className="border-t border-genie-border pt-3 text-sm font-semibold text-genie-text">
                  {names.get(o) ?? 'Salesperson'} ({list.length})
                </p>
                <ul className="flex flex-col divide-y divide-genie-border">
                  {list.map((c) => {
                    const d = daysOpen(c.created_at, today);
                    const state = !c.raised ? 'not raised' : c.admin_reply ? 'replied' : 'waiting for your reply';
                    return (
                      <ChallengeItem
                        key={c.id}
                        api={api}
                        challenge={{ ...c, lead_name: `${c.lead_name ?? 'Lead'} · open ${d === 0 ? 'since today' : `${d} ${d === 1 ? 'day' : 'days'}`} · ${state}` }}
                        isAdmin
                        mine={false}
                        showLead
                        firstReplyElsewhere
                        onChanged={(x) => onChallenges(data.challenges.map((y) => (y.id === x.id ? x : y)).filter((y) => y.status === 'open'))}
                        onRemoved={() => onChallenges(data.challenges.filter((y) => y.id !== c.id))}
                        onError={onError}
                      />
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}
