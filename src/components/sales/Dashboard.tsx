import React, { useEffect, useState } from 'react';
import type { Pack } from '../../lib/priceCalculator/index.ts';
import { inr } from '../../lib/priceCalculator/index.ts';
import { kwhText, sumKwh } from '../../lib/energy/index.ts';
import type { Lead } from '../../lib/salesLeads/index.ts';
import type { StageChance } from '../../lib/salesLeads/needs.ts';
import { DEFAULT_CHANCES, chanceMap } from '../../lib/salesLeads/needs.ts';
import type { Order, Target } from '../../lib/salesTargets/index.ts';
import { addMonths, monthEnd, monthName, thisMonth } from '../../lib/salesTargets/index.ts';
import type { Goal, GoalPlan } from '../../lib/salesGoals/index.ts';
import type { Activity, Challenge } from '../../lib/salesActivities/index.ts';
import type { GoalStatus, MonthData, MovingRow, PersonMonth, TopLead } from '../../lib/salesDashboard/index.ts';
import { moving, personMonth, teamMonth, topOpen, topWon } from '../../lib/salesDashboard/index.ts';
import { PlanStatusPill } from './GoalPlan.tsx';
import { StagePill } from './LeadNeeds.tsx';
import { dateText, todayIso } from './Orders.tsx';
import { ErrorBox, KindNotice, errorText } from '../vehicleService/ui.tsx';
import { countByEnquiry } from '../../lib/salesLeads/enquiry.ts';

type Salesperson = { user_id: string; name: string };

export interface DashboardApi {
  listPacks(): Promise<Pack[]>;
  listLeads(): Promise<Lead[]>;
  listStageChances(): Promise<StageChance[]>;
  listSalespeople(): Promise<Salesperson[]>;
  listTargets(month: string): Promise<Target[]>;
  listOrders(from: string | null, to: string | null): Promise<Order[]>;
  listPlans(month: string): Promise<GoalPlan[]>;
  listGoals(month: string): Promise<Goal[]>;
  listPlannedActivities(): Promise<Activity[]>;
  listChallenges(leadId?: string): Promise<Challenge[]>;
}

function Kpi({ label, value, caption, warn }: { label: string; value: React.ReactNode; caption?: React.ReactNode; warn?: boolean }) {
  return (
    <div className="genie-kpi">
      <p className="text-sm font-medium text-genie-text-secondary">{label}</p>
      <p className={`break-words text-[28px] font-semibold ${warn ? 'text-genie-warning-fg' : 'text-genie-text'}`}>{value}</p>
      <p className="min-h-[17px] text-xs text-genie-text-secondary">{caption ?? ''}</p>
    </div>
  );
}

/** A plain progress bar, value 0..100 (capped). */
function Bar({ pct, label }: { pct: number | null; label: string }) {
  const v = pct === null ? 0 : Math.max(0, Math.min(100, pct));
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={v} className="h-2 w-full overflow-hidden rounded-full bg-genie-muted">
      <div className={`h-full rounded-full ${pct !== null && pct >= 100 ? 'bg-genie-success-fg' : 'bg-genie-primary'}`} style={{ width: `${v}%` }} />
    </div>
  );
}

/**
 * KAN-148: sales dashboard. A salesperson sees the orders won against their goals, goals on track or at risk, the
 * weighted pipeline and what needs doing; the admin sees the team and each salesperson.
 */
export default function Dashboard({ api, me, isAdmin, initial }: { api: DashboardApi; me: { id: string; name: string }; isAdmin: boolean; /** UI audit */ initial?: { month?: string; today?: string } }) {
  const [month, setMonth] = useState(initial?.month ?? thisMonth());
  const today = initial?.today ?? todayIso();
  const [data, setData] = useState<(MonthData & { people: Salesperson[] }) | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    (async () => {
      try {
        const [packs, leads, ch, targets, orders, plans, goals, acts, challenges, people] = await Promise.all([
          api.listPacks(),
          api.listLeads(),
          api.listStageChances(),
          api.listTargets(month),
          api.listOrders(month, monthEnd(month)),
          api.listPlans(month),
          api.listGoals(month),
          api.listPlannedActivities(),
          api.listChallenges(),
          isAdmin ? api.listSalespeople() : Promise.resolve([] as Salesperson[]),
        ]);
        if (!cancelled) setData({ month, today, packs, leads, chances: ch.length ? chanceMap(ch) : DEFAULT_CHANCES, targets, orders, plans, goals, acts, challenges, people });
      } catch (e) {
        if (!cancelled) setError(errorText(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api, isAdmin, month, today]);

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
      {!data ? <p className="text-sm text-genie-text-secondary">Loading…</p> : isAdmin ? <TeamView d={data} /> : <MyView d={data} me={me.id} />}
    </div>
  );
}

/** What the bars measure: orders won against the approved goals, with the admin's target beside (KAN-275). */
interface Against {
  achieved: { kwh: number; revenue: number };
  goalKwh: number;
  goalRevenue: number;
  waitingKwh: number;
  waitingRevenue: number;
  kwhPct: number | null;
  revenuePct: number | null;
}

const goalText = (p: number | null) => (p === null ? 'no approved goals yet' : `${p} % of the goals`);

function GoalCards({ p, target, who }: { p: Against; target: { kwh: number; revenue: number } | null; who: string }) {
  const cover = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)} %` : 'all');
  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Kpi label={p.goalKwh ? `kWh won of ${kwhText(p.goalKwh)} in goals` : 'kWh won'} value={kwhText(p.achieved.kwh)} caption={`${goalText(p.kwhPct)}${p.goalKwh ? ` · ${kwhText(Math.max(0, p.goalKwh - p.achieved.kwh))} to go` : ''}`} />
          <Bar pct={p.kwhPct} label={`${who} kWh won against the goals`} />
        </div>
        <div className="flex flex-col gap-2">
          <Kpi label={p.goalRevenue ? `Revenue won of ${inr(p.goalRevenue)} in goals` : 'Revenue won'} value={inr(p.achieved.revenue)} caption={`${goalText(p.revenuePct)}${p.goalRevenue ? ` · ${inr(Math.max(0, p.goalRevenue - p.achieved.revenue))} to go` : ''}`} />
          <Bar pct={p.revenuePct} label={`${who} revenue won against the goals`} />
        </div>
      </div>
      {p.waitingKwh > 0 && (
        <p className="text-sm text-genie-text-secondary">
          Not counted yet: {kwhText(p.waitingKwh)}, {inr(p.waitingRevenue)} in goals that are not approved.
        </p>
      )}
      <p className="text-sm text-genie-text-secondary">
        {target ? (
          <>
            Target from the admin: {kwhText(target.kwh)}, {inr(target.revenue)}. The approved goals cover{' '}
            <span className="font-semibold text-genie-text">
              {cover(p.goalKwh, target.kwh)} of the kWh and {cover(p.goalRevenue, target.revenue)} of the revenue
            </span>
            .
          </>
        ) : (
          'The admin has not set a target for this month.'
        )}
      </p>
    </>
  );
}

/** KAN-275: which battery models open leads ask for. */
function MovingCard({ leads, owner, packs }: { leads: Lead[]; owner: string | null; packs: Pack[] }) {
  const rows = moving(leads, owner, packs);
  const line = (r: MovingRow) => (
    <li key={r.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 text-sm">
      <span className="min-w-0 text-genie-text">
        <span className="font-medium">{r.label}</span>
        {!r.pack && <span className="text-genie-text-secondary"> · our pack not chosen</span>}
      </span>
      <span className="text-genie-text-secondary">
        <span className="font-semibold text-genie-text">
          {r.pieces.toLocaleString('en-IN')} {r.pieces === 1 ? 'battery' : 'batteries'}
        </span>{' '}
        · {kwhText(r.kwh)} · {r.leads} {r.leads === 1 ? 'lead' : 'leads'}
      </span>
    </li>
  );
  return (
    <section className="genie-card">
      <div>
        <h3 className="genie-card-title">What is moving</h3>
        <p className="text-xs text-genie-text-secondary">Batteries that open leads ask for now, most first. A dealer's quantity is for one month.</p>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-genie-text-secondary">No need recorded on an open lead yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-genie-border">{rows.slice(0, 10).map(line)}</ul>
      )}
      {rows.length > 10 && (
        <details>
          <summary className="flex min-h-12 cursor-pointer items-center text-sm font-medium text-genie-primary">Show {rows.length - 10} more</summary>
          <ul className="flex flex-col divide-y divide-genie-border">{rows.slice(10).map(line)}</ul>
        </details>
      )}
    </section>
  );
}

function GoalRow({ g }: { g: GoalStatus }) {
  return (
    <li className="flex flex-col gap-1 py-2">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span className="flex flex-wrap items-center gap-2 font-medium text-genie-text">
          {g.lead?.name ?? 'Lead'}
          {g.lead && <StagePill stage={g.lead.stage ?? 'lead'} />}
        </span>
        <span className="text-sm text-genie-text-secondary">
          {kwhText(g.wonKwh)} of {kwhText(g.goal.goal_kwh)} by {dateText(g.goal.close_by)}
        </span>
      </div>
      {g.reasons.length > 0 && <p className="text-sm font-medium text-genie-warning-fg">{g.reasons.join(' · ')}</p>}
    </li>
  );
}

function TopList({ title, rows, empty }: { title: string; rows: TopLead[]; empty: string }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm font-medium text-genie-text">{title}</p>
      {rows.length === 0 ? (
        <p className="text-sm text-genie-text-secondary">{empty}</p>
      ) : (
        <ol className="flex flex-col divide-y divide-genie-border">
          {rows.map((r) => (
            <li key={r.lead.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0 truncate text-genie-text">{r.lead.name}</span>
              <span className="shrink-0 font-semibold text-genie-text">{kwhText(r.kwh)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** KAN-258: open leads (not customer, not lost) by what they ask for; a lead asking for two kinds counts in both. */
function EnquiryCard({ leads }: { leads: Lead[] }) {
  const open = leads.filter((l) => l.stage !== 'customer' && l.stage !== 'lost');
  const counts = countByEnquiry(open);
  return (
    <section className="genie-card">
      <div>
        <h3 className="genie-card-title">Open leads by enquiry</h3>
        <p className="text-xs text-genie-text-secondary">
          {open.length} open {open.length === 1 ? 'lead' : 'leads'}. A lead asking for two things counts in both.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {counts.map((c) => (
          <Kpi key={c.id} label={c.label} value={c.count} />
        ))}
      </div>
    </section>
  );
}

function MixCard({ p }: { p: { achieved: PersonMonth['achieved']; deliveredKwh: number; paidKwh: number } }) {
  const a = p.achieved;
  return (
    <section className="genie-card">
      <h3 className="genie-card-title">Orders this month ({a.orders})</h3>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
        {[
          ['New', kwhText(a.newKwh)],
          ['Repeat', kwhText(a.repeatKwh)],
          ['LFP', kwhText(a.lfpKwh)],
          ['NMC', kwhText(a.nmcKwh)],
          ['Delivered', kwhText(p.deliveredKwh)],
          ['Paid', kwhText(p.paidKwh)],
        ].map(([k, v]) => (
          <div key={k} className="flex flex-col">
            <dt className="text-genie-text-secondary">{k}</dt>
            <dd className="font-semibold text-genie-text">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function MyView({ d, me }: { d: MonthData; me: string }) {
  const p = personMonth(me, d);
  const atRisk = p.goals.filter((g) => g.state === 'at_risk');
  const others = p.goals.filter((g) => g.state !== 'at_risk');
  const myLeads = d.leads.filter((l) => l.owner_id === me);
  return (
    <>
      <section className="genie-card">
        <div>
          <h3 className="genie-card-title">My month</h3>
          <p className="text-xs text-genie-text-secondary">
            Orders count on the order date, before GST.
            {p.daysLeft > 0 ? ` ${p.daysLeft} ${p.daysLeft === 1 ? 'day' : 'days'} left${p.kwhPerDay ? `: about ${kwhText(p.kwhPerDay)} a day to reach the goals` : ''}.` : ''}
          </p>
        </div>
        {p.goalKwh === 0 && p.waitingKwh === 0 && <KindNotice title={`No goals for ${monthName(d.month)} yet`} next="Set them in Plan my month: choose the lead, the batteries and the warranty. The revenue is worked out without GST." />}
        <GoalCards who="My" p={p} target={p.target ? { kwh: Number(p.target.kwh_target), revenue: Number(p.target.revenue_target) } : null} />
      </section>

      <section className="genie-card">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="genie-card-title">My goals</h3>
            <p className="text-xs text-genie-text-secondary">
              {p.goals.length ? `${p.reached} reached · ${p.onTrack} on track · ${p.atRisk} at risk` : 'No goals yet: set them in Plan my month.'}
            </p>
          </div>
          <PlanStatusPill status={p.plan?.status ?? null} />
        </div>
        {p.addedWaiting > 0 && <p className="text-sm text-genie-text-secondary">{p.addedWaiting} added {p.addedWaiting === 1 ? 'goal waits' : 'goals wait'} for the admin's approval.</p>}
        {p.goals.length > 0 && !p.goalsCounted && <KindNotice title="Goals do not count yet" next="They count once the admin approves your plan in Plan my month." />}
        {atRisk.length > 0 && <ul className="flex flex-col divide-y divide-genie-border">{atRisk.map((g) => <GoalRow key={g.goal.id} g={g} />)}</ul>}
        {others.length > 0 && (
          <details>
            <summary className="flex min-h-12 cursor-pointer items-center text-sm font-medium text-genie-primary">Reached and on track ({others.length})</summary>
            <ul className="flex flex-col divide-y divide-genie-border">{others.map((g) => <GoalRow key={g.goal.id} g={g} />)}</ul>
          </details>
        )}
      </section>

      <section className="genie-card">
        <h3 className="genie-card-title">To do</h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Kpi label="Overdue" value={p.overdue} warn={p.overdue > 0} caption="activities" />
          <Kpi label="Due today" value={p.dueToday} caption="activities" />
          <Kpi label="Goals at risk" value={p.atRisk} warn={p.atRisk > 0} caption={p.goalsCounted ? 'approved plan' : 'plan not approved'} />
          <Kpi label="Challenges" value={p.openChallenges} caption={p.waitingReply ? `${p.waitingReply} waiting for the admin` : 'open'} />
        </div>
      </section>

      <section className="genie-card">
        <div>
          <h3 className="genie-card-title">Pipeline</h3>
          <p className="text-xs text-genie-text-secondary">Open leads' need, weighted by each stage's chance of closing. Dealer customers count for their monthly reorder.</p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Kpi label={`Weighted kWh of ${p.pipeline.leads} open ${p.pipeline.leads === 1 ? 'lead' : 'leads'}`} value={kwhText(p.pipeline.weightedKwh)} caption={`need ${kwhText(p.pipeline.kwh)} in all`} />
          <Kpi label="Batteries asked for" value={moving(d.leads, me, d.packs).reduce((a, r) => a + r.pieces, 0).toLocaleString('en-IN')} caption="by these leads" />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TopList title="Most kWh won this month" rows={topWon(d.orders.filter((o) => o.owner_id === me), myLeads, d.month)} empty="No orders yet this month." />
          <TopList title="Biggest open leads (weighted)" rows={topOpen(myLeads, d.packs, d.chances)} empty="No open leads with a need recorded." />
        </div>
      </section>

      <MovingCard leads={d.leads} owner={me} packs={d.packs} />
      <EnquiryCard leads={myLeads} />
      <MixCard p={p} />
    </>
  );
}

function TeamView({ d }: { d: MonthData & { people: Salesperson[] } }) {
  const t = teamMonth(d.people, d);
  const toValidate = t.achieved.notValidated;
  return (
    <>
      <section className="genie-card">
        <div>
          <h3 className="genie-card-title">Team</h3>
          <p className="text-xs text-genie-text-secondary">All orders won against the approved goals of all salespeople. Orders count on the order date, before GST.</p>
        </div>
        <GoalCards who="Team" p={t} target={t.kwhTarget || t.revenueTarget ? { kwh: t.kwhTarget, revenue: t.revenueTarget } : null} />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Kpi label="Orders to validate" value={toValidate} warn={toValidate > 0} caption="in Targets" />
          <Kpi label="Plans to approve" value={t.plansWaiting} warn={t.plansWaiting > 0} caption="in Plan my month" />
          <Kpi label="Goals at risk" value={t.goalsAtRisk} warn={t.goalsAtRisk > 0} caption="approved plans" />
          <Kpi label="Waiting for your reply" value={t.waitingReply} warn={t.waitingReply > 0} caption="challenges, in Today" />
        </div>
      </section>

      <section className="genie-card">
        <h3 className="genie-card-title">By salesperson</h3>
        {t.people.length === 0 ? (
          <p className="text-sm text-genie-text-secondary">No salespeople yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-genie-border">
            {t.people.map((p) => (
              <li key={p.ownerId} className="flex flex-col gap-2 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-genie-text">{p.name}</span>
                  <PlanStatusPill status={p.plan?.status ?? null} />
                </div>
                <div className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
                  <div className="flex flex-col gap-1">
                    <p className="text-sm text-genie-text-secondary">
                      <span className="font-semibold text-genie-text">{kwhText(p.achieved.kwh)}</span>
                      {p.goalKwh ? ` of ${kwhText(p.goalKwh)} in goals · ${p.kwhPct} %` : ' won · no approved goals'}
                    </p>
                    <Bar pct={p.kwhPct} label={`${p.name} kWh won against the goals`} />
                  </div>
                  <div className="flex flex-col gap-1">
                    <p className="text-sm text-genie-text-secondary">
                      <span className="font-semibold text-genie-text">{inr(p.achieved.revenue)}</span>
                      {p.goalRevenue ? ` of ${inr(p.goalRevenue)} in goals · ${p.revenuePct} %` : ' won · no approved goals'}
                    </p>
                    <Bar pct={p.revenuePct} label={`${p.name} revenue won against the goals`} />
                  </div>
                </div>
                <p className="text-sm text-genie-text-secondary">
                  {p.goals.length} {p.goals.length === 1 ? 'goal' : 'goals'}
                  {p.goalsCounted ? '' : ' (not approved)'} · <span className={p.atRisk ? 'font-semibold text-genie-warning-fg' : ''}>{p.atRisk} at risk</span> ·{' '}
                  <span className={p.overdue ? 'font-semibold text-genie-warning-fg' : ''}>{p.overdue} overdue</span> · pipeline {kwhText(p.pipeline.weightedKwh)}
                </p>
                <p className="text-sm text-genie-text-secondary">
                  {p.target ? `Target ${kwhText(p.target.kwh_target)}, ${inr(p.target.revenue_target)}` : 'No target set'}
                  {p.waitingKwh > 0 ? ` · not approved yet: ${kwhText(p.waitingKwh)}, ${inr(p.waitingRevenue)}` : ''}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="genie-card">
        <h3 className="genie-card-title">Top leads</h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TopList title="Most kWh won this month" rows={topWon(d.orders, d.leads, d.month)} empty="No orders yet this month." />
          <TopList title="Biggest open leads (weighted)" rows={topOpen(d.leads, d.packs, d.chances)} empty="No open leads with a need recorded." />
        </div>
        <p className="text-xs text-genie-text-secondary">Team pipeline: {kwhText(t.pipeline.weightedKwh)} weighted from {t.pipeline.leads} open leads.</p>
      </section>

      <MovingCard leads={d.leads} owner={null} packs={d.packs} />
      <EnquiryCard leads={d.leads} />
      <MixCard p={{ achieved: t.achieved, deliveredKwh: sumKwh(t.people.map((p) => p.deliveredKwh)), paidKwh: sumKwh(t.people.map((p) => p.paidKwh)) }} />
    </>
  );
}
