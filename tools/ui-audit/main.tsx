/**
 * UI audit page (KAN-107): one service screen inside the real app shell, over sample data.
 * ?screen=<id> picks the screen (see SCREENS); run.mjs opens each at every NFR-APP-008 size.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '../../src/index.css';
import GenieShell from '../../src/components/GenieShell.jsx';
import JobCards from '../../src/components/vehicleService/JobCards.tsx';
import JobCardDetail from '../../src/components/vehicleService/JobCardDetail.tsx';
import AndonBoard from '../../src/components/vehicleService/AndonBoard.tsx';
import PriorityBoard from '../../src/components/vehicleService/PriorityBoard.tsx';
import TechnicianDay from '../../src/components/vehicleService/TechnicianDay.tsx';
import FollowUps from '../../src/components/vehicleService/FollowUps.tsx';
import DeviationsReport from '../../src/components/vehicleService/DeviationsReport.tsx';
import CustomerMeasures from '../../src/components/vehicleService/CustomerMeasures.tsx';
import ProblemSolving from '../../src/components/vehicleService/ProblemSolving.tsx';
import ServiceSetup from '../../src/components/vehicleService/ServiceSetup.tsx';
import { InspectionTile } from '../../src/components/vehicleService/MyInspection.tsx';
import MyWork from '../../src/components/vehicleService/MyWork.tsx';
import TechnicianSkills from '../../src/components/vehicleService/TechnicianSkills.tsx';
import TechnicianTime from '../../src/components/vehicleService/TechnicianTime.tsx';
import PriceCalculator from '../../src/components/sales/PriceCalculator.tsx';
import PriceRates from '../../src/components/sales/PriceRates.tsx';
import Leads, { LeadGoalCard } from '../../src/components/sales/Leads.tsx';
import { GoalFields } from '../../src/components/sales/GoalPlan.tsx';
import { goalPreview } from '../../src/lib/salesGoals/index.ts';
import type { GoalInput } from '../../src/lib/salesGoals/index.ts';

/** KAN-263: the goal form as the salesperson fills it (two batteries, 3-year warranty). */
function GoalFormDemo() {
  const [draft, setDraft] = React.useState<GoalInput>({ lead_id: 'ld1', lines: [{ pack_id: 'sp2', quantity: '20' }, { pack_id: 'sp3', quantity: '2' }], warranty_id: 'w3', revenue: '', close_by: '2026-12-31', note: '' });
  const preview = goalPreview(draft, goalCardData.packs, goalCardData.warranties, goalCardData.rates);
  return (
    <section className="genie-card">
      <h3 className="genie-card-title">Goal for December 2026</h3>
      <GoalFields draft={draft} setDraft={setDraft} month="2026-12-01" packs={goalCardData.packs} warranties={goalCardData.warranties} preview={preview} />
    </section>
  );
}
import Targets from '../../src/components/sales/Targets.tsx';
import GoalPlan from '../../src/components/sales/GoalPlan.tsx';
import Today from '../../src/components/sales/Activities.tsx';
import SalesDashboard from '../../src/components/sales/Dashboard.tsx';
import PriceLists from '../../src/components/sales/PriceLists.tsx';
import { dashboardApi, goalCardData, goalsApi, leadsApi, salesApi, targetsApi, todayApi } from './salesFixtures.ts';
import ExpoLeads from '../../src/components/marketing/ExpoLeads.tsx';
import PackBalancing from '../../src/components/cellMatching/PackBalancing.tsx';
import ResetPassword from '../../src/components/admin/ResetPassword.tsx';
import ManageAccount from '../../src/components/admin/ManageAccount.tsx';
import { PACK_BALANCING_SAMPLE } from './packBalancingFixtures.ts';
import { expoLeadsApi } from './marketingFixtures.ts';
import ProductionLine from '../../src/components/production/ProductionLine.tsx';
import { PRODUCTION_NOW, productionApi } from './productionFixtures.ts';
import Materials from '../../src/components/materials/Materials.tsx';
import { materialsApi } from './materialsFixtures.ts';
import Billing from '../../src/components/billing/Billing.tsx';
import { BILLING_NOW, billingApi } from './billingFixtures.ts';
import Dealers from '../../src/components/dealers/Dealers.tsx';
import MyBatteries from '../../src/components/dealers/MyBatteries.tsx';
import { DEALERS_NOW, dealerApi, dealersApi } from './dealerFixtures.ts';
import Supermarket from '../../src/components/supermarket/Supermarket.tsx';
import { EVERYTHING, PLANNER, SALES, SUPERMARKET_NOW, supermarketApi } from './supermarketFixtures.ts';
import PullToRefresh from '../../src/components/PullToRefresh.tsx';
import UnassignedCells from '../../src/components/UnassignedCells.tsx';
import { naCellsProps } from './gradingFixtures.ts';
import ResumeCheck from '../../src/components/ResumeCheck.tsx';
import { resumeCheckFiles, resumeCheckProps } from './resumeCheckFixtures.ts';
import LoginGate from '../../src/LoginGate.jsx';
import { fakeApi, fullAccess, hiddenRunningApi, inspectionStage, noChecksApi, questionsApi, runningInspection, technicianAccess } from './fixtures.ts';

/** Puts sample files in the page's file input, like a user choosing them. */
function WithFiles({ files, children }: { files: () => File[]; children: React.ReactNode }) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const input = ref.current?.querySelector<HTMLInputElement>('input[type=file]');
    if (!input) return;
    const data = new DataTransfer();
    files().forEach((f) => data.items.add(f));
    input.files = data.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, [files]);
  return <div ref={ref}>{children}</div>;
}

const api = fakeApi;
const a = fullAccess;
export const SCREENS: Record<string, { label: string; render: () => React.ReactNode }> = {
  // KAN-164: Unassigned cells (NA), add new groups only (run.mjs clicks through the steps).
  // KAN-269: the check before resume, with one cell per answer (the files are put in the page's own file input).
  'resume-check': { label: 'Check before resume', render: () => <WithFiles files={resumeCheckFiles}><ResumeCheck {...resumeCheckProps} /></WithFiles> },
  'na-cells': { label: 'Unassigned cells (NA)', render: () => <UnassignedCells {...naCellsProps} /> },
  'service-my-work': { label: 'My work', render: () => <MyWork api={api} access={technicianAccess} /> },
  'service-my-work-hidden-running': { label: 'My work', render: () => <MyWork api={hiddenRunningApi} access={technicianAccess} /> },
  'job-cards': { label: 'Job cards', render: () => <JobCards api={api} access={a} branchId="b1" /> },
  'job-card': { label: 'Job card', render: () => <JobCardDetail api={api} access={a} jobCardId="jc1" onBack={() => undefined} /> },
  // KAN-127: a field service card on its Details tab, before and after the pick-up.
  // KAN-240: the same job card in each earlier phase (opens on that phase's tab).
  'job-card-questions': { label: 'Job card with questions', render: () => <JobCardDetail api={questionsApi} access={a} jobCardId="jc1@inspection" onBack={() => undefined} /> },
  'service-my-inspection': {
    label: 'My work',
    render: () => <InspectionTile inspection={runningInspection()} stage={inspectionStage} main otherRunning={null} now={Date.now()} busy={false} canAct api={questionsApi} act={async (f) => (await f(), true)} />,
  },
  'job-card-no-checks': { label: 'Job card without checks', render: () => <JobCardDetail api={noChecksApi} access={a} jobCardId="jc1@inspection" onBack={() => undefined} /> },
  'job-card-inspection': { label: 'Job card in Inspection', render: () => <JobCardDetail api={api} access={a} jobCardId="jc1@inspection" onBack={() => undefined} /> },
  'job-card-quotation': { label: 'Job card in Quotation', render: () => <JobCardDetail api={api} access={a} jobCardId="jc2@quotation" onBack={() => undefined} /> },
  'job-card-planning': { label: 'Job card in Planning', render: () => <JobCardDetail api={api} access={a} jobCardId="jc1@planning" onBack={() => undefined} /> },
  'job-card-scheduled': { label: 'Job card in Scheduled', render: () => <JobCardDetail api={api} access={a} jobCardId="jc1@scheduled" onBack={() => undefined} /> },
  'job-card-field': { label: 'Field service job card', render: () => <JobCardDetail api={api} access={a} jobCardId="jc3" onBack={() => undefined} /> },
  'job-card-picked-up': { label: 'Picked-up field job card', render: () => <JobCardDetail api={api} access={a} jobCardId="jc6" onBack={() => undefined} /> },
  'service-andon': { label: 'Andon board', render: () => <AndonBoard api={api} access={a} /> },
  'service-priority': { label: 'Priority', render: () => <PriorityBoard api={api} access={a} /> },
  'service-technician-day': { label: 'Technician day', render: () => <TechnicianDay api={api} access={a} /> },
  'service-follow-ups': { label: 'Follow-ups', render: () => <FollowUps api={api} access={a} /> },
  'service-deviations': { label: 'Deviations', render: () => <DeviationsReport api={api} access={a} /> },
  'service-measures': { label: 'Customer measures', render: () => <CustomerMeasures api={api} /> },
  'service-problem-solving': { label: 'Problem solving', render: () => <ProblemSolving api={api} access={a} /> },
  'service-setup': { label: 'Service set-up', render: () => <ServiceSetup api={api} branchId="b1" /> },
  // each part of the set-up, on a service type with components
  ...Object.fromEntries((['checklist', 'problems', 'spares', 'stages', 'targets', 'technicians', 'types', 'calendar', 'vendors', 'models', 'reasons'] as const).map((part) => [`service-setup-${part}`, { label: 'Service set-up', render: () => <ServiceSetup api={api} branchId="b1" initial={{ part, typeId: 'es' }} /> }])),
  'service-skills': { label: 'Technician skills', render: () => <TechnicianSkills api={api} access={a} /> },
  'service-time': { label: 'Technician time', render: () => <TechnicianTime api={api} access={a} /> },
  'service-time-open': { label: 'Technician time (days open)', render: () => <TechnicianTime api={api} access={a} initialTechnicianId="t1" /> },
  // KAN-139: sales price calculator (LFP and NMC packs added) and price per Wh + pack lists.
  'sales-price-calculator': { label: 'Price calculator', render: () => <PriceCalculator api={salesApi} initial={{ lines: [{ packId: 'sp2', quantity: 2 }, { packId: 'sp5', quantity: 1 }], forWhom: 'Sri Balaji EV Motors' }} /> },
  'sales-price-rates': { label: 'Price per Wh', render: () => <PriceRates api={salesApi} /> },
  // KAN-141: leads (admin view: all salespeople) and one lead with models and its price list.
  'marketing-expo-leads': { label: 'Expo leads', render: () => (localStorage.setItem('genie.expoLeads.tab', 'record'), <ExpoLeads api={expoLeadsApi} me={{ id: 'u-me', name: 'Anu' }} isAdmin={false} />) },
  'marketing-expo-leads-list': { label: 'Expo leads', render: () => (localStorage.setItem('genie.expoLeads.tab', 'leads'), <ExpoLeads api={expoLeadsApi} me={{ id: 'u-me', name: 'Anu' }} isAdmin={false} />) },
  'marketing-expo-leads-admin': { label: 'Expo leads', render: () => (localStorage.setItem('genie.expoLeads.tab', 'leads'), <ExpoLeads api={expoLeadsApi} me={{ id: 'u-me', name: 'Anu' }} isAdmin />) },
  'marketing-expo-leads-team': { label: 'Expo leads', render: () => (localStorage.setItem('genie.expoLeads.tab', 'team'), <ExpoLeads api={expoLeadsApi} me={{ id: 'u-me', name: 'Anu' }} isAdmin />) },
  // KAN-231: Production line, its four tabs (team on Line, production admin elsewhere).
  'production-line': { label: 'Production line', render: () => <ProductionLine api={productionApi} isAdmin={false} nowMs={PRODUCTION_NOW} initialTab="line" /> },
  'production-orders': { label: 'Production line', render: () => <ProductionLine api={productionApi} isAdmin nowMs={PRODUCTION_NOW} initialTab="orders" /> },
  'production-planner': { label: 'Production line', render: () => <ProductionLine api={productionApi} isAdmin={false} canRecord={false} canManageOrders nowMs={PRODUCTION_NOW} initialTab="orders" /> },
  'production-planner-line': { label: 'Production line', render: () => <ProductionLine api={productionApi} isAdmin={false} canRecord={false} canManageOrders nowMs={PRODUCTION_NOW} initialTab="line" /> },
  // Materials: the production planner.
  'materials-stock': { label: 'Materials', render: () => <Materials api={materialsApi} initialTab="stock" /> },
  'materials-list': { label: 'Materials', render: () => <Materials api={materialsApi} initialTab="list" /> },
  'materials-recipe': { label: 'Materials', render: () => <Materials api={materialsApi} initialTab="recipe" initialModel="m1" /> },
  // Supermarket: a salesperson, everything (admin), and the production planner.
  'supermarket-stock': { label: 'Supermarket', render: () => <Supermarket api={supermarketApi} access={SALES} meId="u-me" nowMs={SUPERMARKET_NOW} initialTab="stock" /> },
  'supermarket-my-blocks': { label: 'Supermarket', render: () => <Supermarket api={supermarketApi} access={SALES} meId="u-me" nowMs={SUPERMARKET_NOW} initialTab="blocks" /> },
  'supermarket-blocks': { label: 'Supermarket', render: () => <Supermarket api={supermarketApi} access={EVERYTHING} meId="u-me" nowMs={SUPERMARKET_NOW} initialTab="blocks" /> },
  // Billing: accounts, and the sales admin.
  'billing-open': { label: 'Billing', render: () => <Billing api={billingApi} access={{ canBill: true, canPrice: false }} nowMs={BILLING_NOW} /> },
  'billing-admin': { label: 'Billing', render: () => <Billing api={billingApi} access={{ canBill: true, canPrice: true }} nowMs={BILLING_NOW} /> },
  'billing-billed': { label: 'Billing', render: () => <Billing api={billingApi} access={{ canBill: true, canPrice: false }} nowMs={BILLING_NOW} initialTab="billed" /> },
  // Dealers: the dealer's own page, and the sales admin.
  'dealer-follow-ups': { label: 'My batteries', render: () => <MyBatteries api={dealerApi} nowMs={DEALERS_NOW} /> },
  'dealer-stock': { label: 'My batteries', render: () => <MyBatteries api={dealerApi} nowMs={DEALERS_NOW} initialTab="stock" initialSell="u1" /> },
  'dealer-sold': { label: 'My batteries', render: () => <MyBatteries api={dealerApi} nowMs={DEALERS_NOW} initialTab="sold" /> },
  'dealers-load': { label: 'Dealers', render: () => <Dealers api={dealersApi} nowMs={DEALERS_NOW} initialTab="load" initialDealer="c1" /> },
  'dealers-load-pick': { label: 'Dealers', render: () => <Dealers api={dealersApi} nowMs={DEALERS_NOW} initialTab="load" /> },
  'dealers-warranty': { label: 'Dealers', render: () => <Dealers api={dealersApi} nowMs={DEALERS_NOW} initialTab="warranty" /> },
  'dealers-list': { label: 'Dealers', render: () => <Dealers api={dealersApi} nowMs={DEALERS_NOW} /> },
  'dealers-customers': { label: 'Dealers', render: () => <Dealers api={dealersApi} nowMs={DEALERS_NOW} initialTab="customers" /> },
  'dealers-logins': { label: 'Dealers', render: () => <Dealers api={dealersApi} nowMs={DEALERS_NOW} initialTab="logins" /> },
  'supermarket-store': { label: 'Supermarket', render: () => <Supermarket api={supermarketApi} access={PLANNER} meId="u-me" nowMs={SUPERMARKET_NOW} initialTab="store" /> },
  'pack-balancing': { label: 'Pack balancing', render: () => <PackBalancing initial={PACK_BALANCING_SAMPLE} /> },
  'pack-balancing-result': { label: 'Pack balancing', render: () => <PackBalancing initial={PACK_BALANCING_SAMPLE} iterateOnOpen /> },
  'admin-reset-password': { label: 'Admin Studio', render: () => <div className="bg-blue-50 p-4"><ResetPassword api={{ setPassword: async () => ({}) }} userId="3f2b8c1e-4a5d-4e6f-9a0b-1c2d3e4f5a6b" userLabel="Ravi" initialOpen /></div> },
  'admin-account-used': { label: 'Admin Studio', render: () => <div className="bg-blue-50 p-4"><ManageAccount api={{ disable: async () => ({}), enable: async () => ({}), remove: async () => ({}), usage: async () => [{ record: 'vs_job_cards.created_by', n: 12 }, { record: 'mf_stage_logs.started_by', n: 40 }] }} userId="u1" userLabel="Ravi" disabled={null} isSelf={false} onChanged={() => undefined} /></div> },
  'admin-account-unused': { label: 'Admin Studio', render: () => <div className="bg-blue-50 p-4"><ManageAccount api={{ disable: async () => ({}), enable: async () => ({}), remove: async () => ({}), usage: async () => [] }} userId="u2" userLabel="Test user" disabled={null} isSelf={false} onChanged={() => undefined} /></div> },
  'admin-account-disabled': { label: 'Admin Studio', render: () => <div className="bg-blue-50 p-4"><ManageAccount api={{ disable: async () => ({}), enable: async () => ({}), remove: async () => ({}), usage: async () => [{ record: 'sp_leads.owner_id', n: 30 }] }} userId="u3" userLabel="Meena" disabled={{ disabled_at: '2026-12-28T06:00:00Z', disabled_roles: ['sales'] }} isSelf={false} onChanged={() => undefined} /></div> },
  'production-output': { label: 'Production line', render: () => <ProductionLine api={productionApi} isAdmin nowMs={PRODUCTION_NOW} initialTab="output" /> },
  'production-times': { label: 'Production line', render: () => <ProductionLine api={productionApi} isAdmin nowMs={PRODUCTION_NOW} initialTab="times" /> },
  'production-flow': { label: 'Production line', render: () => <ProductionLine api={productionApi} isAdmin nowMs={PRODUCTION_NOW} initialTab="flow" /> },
  'production-setup': { label: 'Production line', render: () => <ProductionLine api={productionApi} isAdmin nowMs={PRODUCTION_NOW} initialTab="setup" /> },
  'sales-leads': { label: 'Leads', render: () => <Leads api={leadsApi} me={{ id: 'u-me', name: 'Anu' }} isAdmin /> },
  // KAN-143: Price lists (choose a lead; with a lead chosen) and the history.
  'sales-price-lists': { label: 'Price lists', render: () => <PriceLists api={leadsApi} me={{ id: 'u-me', name: 'Anu' }} isAdmin={false} onOpenLead={() => undefined} /> },
  'sales-price-lists-lead': { label: 'Price lists', render: () => <PriceLists api={leadsApi} me={{ id: 'u-me', name: 'Anu' }} isAdmin={false} onOpenLead={() => undefined} initial={{ leadId: 'ld1' }} /> },
  'sales-lead-admin': { label: 'Leads', render: () => <Leads api={leadsApi} me={{ id: 'u-me', name: 'Anu' }} isAdmin initial={{ openLeadId: 'ld3' }} /> },
  // KAN-258: a vehicle service lead, for someone who may make job cards
  'sales-lead-service': { label: 'Leads', render: () => <Leads api={leadsApi} me={{ id: 'u-me', name: 'Anu' }} isAdmin={false} initial={{ openLeadId: 'ld3' }} onMakeJobCard={() => undefined} /> },
  'sales-dashboard': { label: 'Sales dashboard', render: () => <SalesDashboard api={dashboardApi} me={{ id: 'u-me', name: 'Anu' }} isAdmin={false} initial={{ month: '2026-12-01', today: '2026-12-16' }} /> },
  'sales-dashboard-admin': { label: 'Sales dashboard', render: () => <SalesDashboard api={dashboardApi} me={{ id: 'u-admin', name: 'Kavi' }} isAdmin initial={{ month: '2026-12-01', today: '2026-12-16' }} /> },
  'sales-today': { label: 'Today', render: () => <Today api={todayApi} me={{ id: 'u-me', name: 'Anu' }} isAdmin={false} today="2026-12-16" /> },
  'sales-today-admin': { label: 'Today', render: () => <Today api={todayApi} me={{ id: 'u-admin', name: 'Kavi' }} isAdmin today="2026-12-16" /> },
  'sales-plan': { label: 'Plan my month', render: () => <GoalPlan api={goalsApi} me={{ id: 'u-me', name: 'Anu' }} isAdmin={false} initial={{ month: '2026-12-01' }} /> },
  // KAN-259: from a lead's "Set a goal" (lead chosen in Add a goal); a lead page without a goal this month
  'sales-plan-start': { label: 'Plan my month', render: () => <GoalPlan api={goalsApi} me={{ id: 'u-me', name: 'Anu' }} isAdmin={false} initial={{ month: '2026-12-01', leadId: 'ld4' }} /> },
  'sales-lead-goal': { label: 'Leads', render: () => <Leads api={leadsApi} me={{ id: 'u-me', name: 'Anu' }} isAdmin={false} initial={{ openLeadId: 'ld4' }} onSetGoal={() => undefined} /> },
  // KAN-260: the admin on a salesperson's lead (goal shown, Open Anu's plan)
  'sales-lead-goal-admin': { label: 'Leads', render: () => <Leads api={leadsApi} me={{ id: 'u-admin', name: 'Kavi' }} isAdmin initial={{ openLeadId: 'ld1' }} onReviewPlan={() => undefined} /> },
  // KAN-260: the goal card alone: my lead without a goal; my lead with a goal; the admin on Anu's lead
  'sales-goal-card-new': { label: 'Leads', render: () => <div className="flex flex-col gap-4"><LeadGoalCard api={leadsApi} lead={goalCardData.leads.find((l) => l.id === 'ld4')!} meId="u-me" ownerName={null} packs={goalCardData.packs} rates={goalCardData.rates} onOpenPlan={() => undefined} onError={() => undefined} /></div> },
  'sales-goal-card-mine': { label: 'Leads', render: () => <div className="flex flex-col gap-4"><LeadGoalCard api={leadsApi} lead={goalCardData.leads.find((l) => l.id === 'ld1')!} meId="u-me" ownerName={null} packs={goalCardData.packs} rates={goalCardData.rates} onOpenPlan={() => undefined} onError={() => undefined} /></div> },
  'sales-goal-card-next': { label: 'Leads', render: () => <div className="flex flex-col gap-4"><LeadGoalCard api={leadsApi} lead={goalCardData.leads.find((l) => l.id === 'ld1')!} meId="u-me" ownerName={null} packs={goalCardData.packs} rates={goalCardData.rates} initial={{ nextMonth: true }} onOpenPlan={() => undefined} onError={() => undefined} /></div> },
  'sales-goal-card-admin': { label: 'Leads', render: () => <div className="flex flex-col gap-4"><LeadGoalCard api={leadsApi} lead={goalCardData.leads.find((l) => l.id === 'ld1')!} meId="u-admin" ownerName="Anu" packs={goalCardData.packs} rates={goalCardData.rates} onReviewPlan={() => undefined} onError={() => undefined} /></div> },
  // KAN-261: an admin's own plan (My plan tab)
  'sales-plan-admin-mine': { label: 'Plan my month', render: () => <GoalPlan api={goalsApi} me={{ id: 'u-me', name: 'Anu' }} isAdmin initial={{ month: '2026-12-01', mine: true }} /> },
  // KAN-263: the goal form: batteries, warranty, kWh and price worked out
  'sales-goal-form': { label: 'Leads', render: () => <GoalFormDemo /> },
  'sales-plan-team': { label: 'Plan my month', render: () => <GoalPlan api={goalsApi} me={{ id: 'u-admin', name: 'Kavi' }} isAdmin initial={{ month: '2026-12-01' }} /> },
  'sales-plan-review': { label: 'Plan my month', render: () => <GoalPlan api={goalsApi} me={{ id: 'u-admin', name: 'Kavi' }} isAdmin initial={{ month: '2026-12-01', review: 'u-other' }} /> },
  'sales-targets': { label: 'Targets', render: () => <Targets api={targetsApi} me={{ id: 'u-me', name: 'Anu' }} isAdmin={false} initial={{ month: '2026-12-01' }} /> },
  'sales-targets-admin': { label: 'Targets', render: () => <Targets api={targetsApi} me={{ id: 'u-admin', name: 'Kavi' }} isAdmin initial={{ month: '2026-12-01' }} /> },
  'sales-lead': { label: 'Leads', render: () => <Leads api={leadsApi} me={{ id: 'u-me', name: 'Anu' }} isAdmin={false} initial={{ openLeadId: 'ld1' }} /> },
  'service-skills-cell': { label: 'Technician skills (cell open)', render: () => <TechnicianSkills api={api} access={a} initialSelection={{ technicianId: 't2', problemTypeId: 'pt2' }} /> },
};

const screen = new URLSearchParams(location.search).get('screen') ?? 'job-cards';
const groups = [{ id: 'service', label: 'Service', breadcrumb: 'Service', items: Object.entries(SCREENS).map(([id, s]) => ({ id, label: s.label, description: '' })) }];

createRoot(document.getElementById('root')!).render(
  // The sign-in screen (no database configured here, so it always asks to sign in).
  screen === 'login' ? <LoginGate>{null}</LoginGate> : <>
  {/* KAN-112: as in MainApp; a refresh is counted on <html data-refreshed> for the pull check. */}
  <PullToRefresh onRefresh={() => (document.documentElement.dataset.refreshed = String(Number(document.documentElement.dataset.refreshed ?? 0) + 1))} />
  <GenieShell groups={groups} currentView={screen} onSelect={(id: string) => (location.search = `?screen=${id}`)} user={{ name: 'Kavi', roleLabel: 'Admin', place: 'Anna Nagar' }} onSignOut={() => undefined} topBarRight={null}>
    {SCREENS[screen]?.render() ?? <p>Unknown screen {screen}</p>}
  </GenieShell>
  </>,
);
