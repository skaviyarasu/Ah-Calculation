import React, { useEffect, useState } from 'react';
import type { Pack, Rate } from '../../lib/priceCalculator/index.ts';
import { inr } from '../../lib/priceCalculator/index.ts';
import { kwhText, sumKwh } from '../../lib/energy/index.ts';
import type { Lead, SentPriceList } from '../../lib/salesLeads/index.ts';
import type { StageChance } from '../../lib/salesLeads/needs.ts';
import { DEFAULT_CHANCES, chanceMap } from '../../lib/salesLeads/needs.ts';
import type { Order, Target } from '../../lib/salesTargets/index.ts';
import { addMonths, monthEnd, monthName, thisMonth } from '../../lib/salesTargets/index.ts';
import type { Goal, GoalPlan } from '../../lib/salesGoals/index.ts';
import type { Activity, Challenge } from '../../lib/salesActivities/index.ts';
import type { GoalStatus, MonthData, PersonMonth, Quoted, TopLead } from '../../lib/salesDashboard/index.ts';
import { personMonth, teamMonth, topOpen, topWon } from '../../lib/salesDashboard/index.ts';
import { PlanStatusPill } from './GoalPlan.tsx';
import { StagePill } from './LeadNeeds.tsx';
import { dateText, todayIso } from './Orders.tsx';
import { ErrorBox, KindNotice, errorText } from '../vehicleService/ui.tsx';
import { countByEnquiry } from '../../lib/salesLeads/enquiry.ts';

type Salesperson = { user_id: string; name: string };

export interface DashboardApi {
  listPacks(): Promise<Pack[]>;
  listRates(): Promise<Rate[]>;
  listLeads(): Promise<Lead[]>;
  listStageChances(): Promise<StageChance[]>;
  listSalespeople(): Promise<Salesperson[]>;
  listTargets(month: string): Promise<Target[]>;
  listOrders(from: string | null, to: string | null): Promise<Order[]>;
  listPlans(month: string): Promise<GoalPlan[]>;
  listGoals(month: string): Promise<Goal[]>;
  listPlannedActivities(): Promise<Activity[]>;
  listChallenges(leadId?: string): Promise<Challenge[]>;
  /** KAN-233: price lists dated from `from` up to (not including) `to`. */
  listPriceLists(from: string, to: string): Promise<SentPriceList[]>;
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

const pctText = (p: number | null) => (p === null ? 'no target' : `${p} %`);

/**
 * KAN-148: sales dashboard. A salesperson sees their month against the target, goals on track or at risk, the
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
        const [packs, rates, leads, ch, targets, orders, plans, goals, acts, challenges, people, priceLists] = await Promise.all([
          api.listPacks(),
          api.listRates(),
          api.listLeads(),
          api.listStageChances(),
          api.listTargets(month),
          api.listOrders(month, monthEnd(month)),
          api.listPlans(month),
          api.listGoals(month),
          api.listPlannedActivities(),
          api.listChallenges(),
          isAdmin ? api.listSalespeople() : Promise.resolve([] as Salesperson[]),
          api.listPriceLists(month, monthEnd(month)),
        ]);
        if (!cancelled) setData({ month, today, packs, rates, leads, chances: ch.length ? chanceMap(ch) : DEFAULT_CHANCES, targets, orders, plans, goals, acts, challenges, people, priceLists });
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

function TargetCards({ p }: { p: PersonMonth }) {
  const a = p.achieved;
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div className="flex flex-col gap-2">
        <Kpi label={p.target ? `kWh won of ${kwhText(p.target.kwh_target)}` : 'kWh won'} value={kwhText(a.kwh)} caption={p.target ? `${pctText(p.kwhPct)} · ${kwhText(p.kwhLeft ?? 0)} to go` : 'no target set'} />
        <Bar pct={p.kwhPct} label="kWh against target" />
      </div>
      <div className="flex flex-col gap-2">
        <Kpi label={p.target ? `Revenue of ${inr(p.target.revenue_target)}` : 'Revenue (before GST)'} value={inr(a.revenue)} caption={p.target ? `${pctText(p.revenuePct)} · ${inr(p.revenueLeft ?? 0)} to go` : 'no target set'} />
        <Bar pct={p.revenuePct} label="Revenue against target" />
      </div>
    </div>
  );
}

/** KAN-233: the value quoted on price lists this month against the value won from them. */
function QuotedKpis({ q }: { q: Quoted }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <Kpi label="Value quoted (before GST)" value={inr(q.value)} caption={q.leads ? `${q.leads} ${q.leads === 1 ? 'lead' : 'leads'} · ${kwhText(q.kwh)} · ${q.lists} ${q.lists === 1 ? 'price list' : 'price lists'}` : 'no price list with quantities yet'} />
      <Kpi label="Won from these price lists" value={inr(q.won)} caption={q.value > 0 ? `${Math.round((q.won / q.value) * 100)} % of the value quoted` : 'orders placed from a price list'} />
    </div>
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
            {p.daysLeft > 0 ? ` ${p.daysLeft} ${p.daysLeft === 1 ? 'day' : 'days'} left${p.kwhPerDay ? `: about ${kwhText(p.kwhPerDay)} a day to reach the kWh target` : ''}.` : ''}
          </p>
        </div>
        {!p.target && <KindNotice title={`No target for ${monthName(d.month)} yet`} next="The admin sets the month's kWh and revenue target." />}
        <TargetCards p={p} />
        <QuotedKpis q={p.quoted} />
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
          <Kpi label="Weighted revenue (before GST)" value={inr(p.pipeline.weightedRevenue)} />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TopList title="Most kWh won this month" rows={topWon(d.orders.filter((o) => o.owner_id === me), myLeads, d.month)} empty="No orders yet this month." />
          <TopList title="Biggest open leads (weighted)" rows={topOpen(myLeads, d.packs, d.rates, d.chances)} empty="No open leads with a need recorded." />
        </div>
      </section>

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
          <p className="text-xs text-genie-text-secondary">All salespeople against the sum of their targets. Orders count on the order date, before GST.</p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Kpi label={t.kwhTarget ? `kWh won of ${kwhText(t.kwhTarget)}` : 'kWh won'} value={kwhText(t.achieved.kwh)} caption={pctText(t.kwhPct)} />
            <Bar pct={t.kwhPct} label="Team kWh against target" />
          </div>
          <div className="flex flex-col gap-2">
            <Kpi label={t.revenueTarget ? `Revenue of ${inr(t.revenueTarget)}` : 'Revenue (before GST)'} value={inr(t.achieved.revenue)} caption={pctText(t.revenuePct)} />
            <Bar pct={t.revenuePct} label="Team revenue against target" />
          </div>
        </div>
        <QuotedKpis q={t.quoted} />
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
                      {p.target ? ` of ${kwhText(p.target.kwh_target)} · ${pctText(p.kwhPct)}` : ' · no target'}
                    </p>
                    <Bar pct={p.kwhPct} label={`${p.name} kWh against target`} />
                  </div>
                  <div className="flex flex-col gap-1">
                    <p className="text-sm text-genie-text-secondary">
                      <span className="font-semibold text-genie-text">{inr(p.achieved.revenue)}</span>
                      {p.target ? ` of ${inr(p.target.revenue_target)} · ${pctText(p.revenuePct)}` : ' · no target'}
                    </p>
                    <Bar pct={p.revenuePct} label={`${p.name} revenue against target`} />
                  </div>
                </div>
                <p className="text-sm text-genie-text-secondary">
                  {p.goals.length} {p.goals.length === 1 ? 'goal' : 'goals'}
                  {p.goalsCounted ? '' : ' (not approved)'} · <span className={p.atRisk ? 'font-semibold text-genie-warning-fg' : ''}>{p.atRisk} at risk</span> ·{' '}
                  <span className={p.overdue ? 'font-semibold text-genie-warning-fg' : ''}>{p.overdue} overdue</span> · pipeline {kwhText(p.pipeline.weightedKwh)}
                </p>
                <p className="text-sm text-genie-text-secondary">
                  Quoted <span className="font-semibold text-genie-text">{inr(p.quoted.value)}</span> to {p.quoted.leads} {p.quoted.leads === 1 ? 'lead' : 'leads'} · won from price lists {inr(p.quoted.won)}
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
          <TopList title="Biggest open leads (weighted)" rows={topOpen(d.leads, d.packs, d.rates, d.chances)} empty="No open leads with a need recorded." />
        </div>
        <p className="text-xs text-genie-text-secondary">Team pipeline: {kwhText(t.pipeline.weightedKwh)} weighted from {t.pipeline.leads} open leads.</p>
      </section>

      <EnquiryCard leads={d.leads} />
      <MixCard p={{ achieved: t.achieved, deliveredKwh: sumKwh(t.people.map((p) => p.deliveredKwh)), paidKwh: sumKwh(t.people.map((p) => p.paidKwh)) }} />
    </>
  );
}
