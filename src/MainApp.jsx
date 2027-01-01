import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import App from "./App";
import PackBalancing from "./components/cellMatching/PackBalancing.tsx";
import AdminPanel from "./components/AdminPanel";
import InventoryManagement from "./components/InventoryManagement";
import AccountingDashboard from "./components/AccountingDashboard";
import CellGrouping from "./components/CellGrouping";
import ResumeCheck from "./components/ResumeCheck";
import GenieShell from "./components/GenieShell";
import GradingHistory from "./components/GradingHistory";
import UnassignedCells from "./components/UnassignedCells";
import JobCards from "./components/vehicleService/JobCards";
import ServiceSetup from "./components/vehicleService/ServiceSetup";
import DeviationsReport from "./components/vehicleService/DeviationsReport";
import AndonBoard from "./components/vehicleService/AndonBoard";
import PriorityBoard from "./components/vehicleService/PriorityBoard";
import FollowUps from "./components/vehicleService/FollowUps";
import TechnicianDay from "./components/vehicleService/TechnicianDay";
import TechnicianSkills from "./components/vehicleService/TechnicianSkills";
import TechnicianTime from "./components/vehicleService/TechnicianTime";
import MyWork from "./components/vehicleService/MyWork";
import { KindNotice, KindNoticeButton } from "./components/vehicleService/ui.tsx";
import ProblemSolving from "./components/vehicleService/ProblemSolving";
import CustomerMeasures from "./components/vehicleService/CustomerMeasures";
import PriceCalculator from "./components/sales/PriceCalculator";
import PriceRates from "./components/sales/PriceRates";
import Leads from "./components/sales/Leads";
import ExpoLeads from "./components/marketing/ExpoLeads";
import ProductionLine from "./components/production/ProductionLine";
import Billing from "./components/billing/Billing";
import Dealers from "./components/dealers/Dealers";
import MyBatteries from "./components/dealers/MyBatteries";
import Supermarket from "./components/supermarket/Supermarket";
import Materials from "./components/materials/Materials";
import Targets from "./components/sales/Targets";
import GoalPlan from "./components/sales/GoalPlan";
import Today from "./components/sales/Activities";
import SalesDashboard from "./components/sales/Dashboard";
import PriceLists from "./components/sales/PriceLists";
import { useRole } from "./hooks/useRole";
import { recordView, restoreState, startView, syncView } from "./lib/appHistory";
import PullToRefresh from "./components/PullToRefresh";
import { installHelpNotice, useInstallPrompt } from "./lib/installPrompt";
import { LAPTOP_ONLY_NOTICE, forDevice, useTouchOnlyDevice, viewAllowedOnDevice } from "./lib/deviceKind";
import { useBranch } from "./hooks/useBranch";
import { useCellGroupingAccess } from "./hooks/useCellGroupingAccess";
import { useVehicleServiceAccess } from "./hooks/useVehicleServiceAccess";
import { useSalesAccess } from "./hooks/useSalesAccess";
import { useBillingAccess } from "./hooks/useBillingAccess";
import { useDealerAccess } from "./hooks/useDealerAccess";
import { useMarketingAccess } from "./hooks/useMarketingAccess";
import { useProductionAccess } from "./hooks/useProductionAccess";
import { useJobOptimizerAccess } from "./hooks/useJobOptimizerAccess";
import { landingView } from "./lib/landing";
import { auth, billing, cellGrouping, dealers, expoLeads, materials, priceCalculator, production, salesActivities, salesDashboard, salesGoals, salesLeads, salesTargets, supermarket, vehicleService } from "./lib/supabase";
import { ROLE_METADATA } from "./constants/rolePermissionMatrix";

// Office-network restriction for Group cells (database/20_cell_grouping_office_network.sql)
const officeNetwork = {
  getStatus: cellGrouping.getOfficeStatus,
  list: cellGrouping.listOfficeIps,
  add: cellGrouping.addOfficeIp,
  remove: cellGrouping.removeOfficeIp,
  // Approved devices (database/22_cell_grouping_devices.sql)
  devices: {
    getStatus: cellGrouping.getDeviceStatus,
    request: cellGrouping.requestDevice,
    list: cellGrouping.listDevices,
    decide: cellGrouping.decideDevice,
  },
};

// Runs with NA cells to rerun after new rules go live (database/25_cell_grouping_na_reruns.sql)
const naReruns = {
  listCandidates: cellGrouping.listRerunCandidates,
  runFileText: cellGrouping.runFileText,
  getRulesVersion: cellGrouping.getRulesVersion,
};

function MainApp() {
  // KAN-112: a refresh reopens the page that was open (the browser keeps the history entry).
  const [currentView, setCurrentView] = useState(() => startView(restoreState(), "ah-balancer"));
  // KAN-112: pull down to refresh reloads the open page's data by mounting it again.
  const [refreshKey, setRefreshKey] = useState(0);
  const refreshPage = useCallback(() => setRefreshKey((k) => k + 1), []);
  const { canInstall, help: installHelp, install } = useInstallPrompt();
  // KAN-114: Pack manufacturing and Cell grading are laptop-only; a phone or tablet does not see them.
  const touchOnly = useTouchOnlyDevice();

  // Pages are history entries, so the phone's back button steps back through them
  // (src/lib/appHistory.ts). Redirects below only replace the entry.
  // KAN-143: Price lists → open a lead on the Leads screen.
  const [leadToOpen, setLeadToOpen] = useState(null);
  // KAN-258: a sales lead asking for vehicle service → New job card with its name and phone.
  const [jobCardCustomer, setJobCardCustomer] = useState(null);
  // KAN-259: a lead's "Set a goal" → Plan my month with that lead chosen; KAN-260: the admin opens a salesperson's plan.
  const [goalLead, setGoalLead] = useState(null);
  const [planToReview, setPlanToReview] = useState(null);
  // KAN-270: the month chosen on the lead (this or next month)
  const [planMonth, setPlanMonth] = useState(undefined);
  const openView = useCallback((view) => {
    recordView(view);
    setCurrentView(view);
  }, []);
  // From the menu, Leads opens on its list (not on a lead picked earlier from Price lists).
  const openMenuView = useCallback((view) => {
    setLeadToOpen(null);
    setJobCardCustomer(null);
    setGoalLead(null);
    setPlanToReview(null);
    openView(view);
  }, [openView]);
  useEffect(() => {
    syncView(currentView);
  }, [currentView]);
  useEffect(() => {
    const onPop = (event) => setCurrentView(event.state?.view || "ah-balancer");
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState("");
  const { isAdmin, loading, canViewInventory, currentUser, userRole } = useRole();
  const {
    canManageRules,
    canProcessReports,
    canAdmin: canAdminGrading,
    loading: groupingLoading,
  } = useCellGroupingAccess(isAdmin, loading);
  // KAN-168: Pack manufacturing (Job Optimizer) only for roles given use_job_optimizer.
  const { canUse: canUseJobOptimizer, loading: optimizerLoading } = useJobOptimizerAccess(isAdmin, loading);
  const canUseCellGrouping = canManageRules || canProcessReports;
  const {
    currentBranch,
    loading: branchLoading,
  } = useBranch();
  const {
    canView: canViewJobCards,
    canManageJobCards,
    canRecordCharges,
    canManageSetup: canManageServiceSetup,
    canRecordOwnWork,
    canSeeCost,
    isServiceAdmin,
    loading: serviceLoading,
  } = useVehicleServiceAccess(isAdmin, loading);
  // KAN-139: sales price calculator (Sales role) and price per Wh + packs (admin).
  // KAN-167: admin rights per module (admin_service, admin_sales, admin_cell_grading); Administrator has all.
  const { canUse: canUsePriceCalculator, canManage: canManagePrices, canAdmin: canAdminSales, loading: salesLoading } = useSalesAccess(isAdmin, loading);
  // KAN-226: Marketing (expo leads): members record their own leads; the marketing admin sees all.
  const { canRecord: canRecordExpoLeads, canAdmin: canAdminMarketing, loading: marketingLoading } = useMarketingAccess(isAdmin, loading);
  // KAN-231: Production line: the team starts and finishes packs at each stage; the production admin opens work orders.
  const { canRecord: canRecordProduction, canAdmin: canAdminProduction, canManageOrders: canManageWorkOrders, canView: canViewProduction, loading: productionLoading } = useProductionAccess(isAdmin, loading);
  // A scanned unit sticker opens the app at ?unit=TAG: show that unit under Job cards.
  const [scannedUnitTag] = useState(() => new URLSearchParams(window.location.search).get("unit"));
  useEffect(() => {
    if (!scannedUnitTag) return;
    setCurrentView("job-cards");
    const url = new URL(window.location.href);
    url.searchParams.delete("unit");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }, [scannedUnitTag]);
  const serviceAccess = useMemo(
    () => ({ canView: canViewJobCards, canManageJobCards, canRecordCharges, canManageSetup: canManageServiceSetup, canRecordOwnWork, canSeeCost, isAdmin: isServiceAdmin }),
    [canViewJobCards, canManageJobCards, canRecordCharges, canManageServiceSetup, canRecordOwnWork, canSeeCost, isServiceAdmin]
  );

  // KAN-106: a technician (records own work, does not run job cards) opens the app on My work.
  const landedRef = useRef(false);
  useEffect(() => {
    if (serviceLoading || landedRef.current) return;
    landedRef.current = true;
    if (canRecordOwnWork && !canManageJobCards && !isAdmin && currentView === "ah-balancer" && !scannedUnitTag) {
      setCurrentView("service-my-work"); // syncView replaces the history entry
    }
  }, [serviceLoading, canRecordOwnWork, canManageJobCards, isAdmin, currentView, scannedUnitTag]);

  // Redirect away from admin-only views: Admin Studio is Administrator only; grading history and NA cells are for the
  // grading admin (KAN-167). The page-not-in-menu check below then picks the landing page.
  useEffect(() => {
    if (currentView === "admin" && !loading && !isAdmin) setCurrentView("ah-balancer");
    if ((currentView === "grading-history" || currentView === "unassigned-cells") && !groupingLoading && !canAdminGrading) setCurrentView("ah-balancer");
  }, [currentView, isAdmin, loading, canAdminGrading, groupingLoading]);

  // Redirect away from cell grouping if the user is neither admin nor operator
  useEffect(() => {
    if ((currentView === "cell-grouping" || currentView === "resume-check") && !groupingLoading && !canUseCellGrouping) {
      setCurrentView("ah-balancer");
    }
  }, [currentView, canUseCellGrouping, groupingLoading]);

  // Redirect away from vehicle service views without access (vehicle_service permissions)
  useEffect(() => {
    if (serviceLoading) return;
    if (((currentView === "job-cards" || currentView === "service-deviations" || currentView === "service-andon" || currentView === "service-priority" || currentView === "service-follow-ups" || currentView === "service-technician-day" || currentView === "service-problem-solving" || currentView === "service-measures") && !canViewJobCards) || (currentView === "service-setup" && !canManageServiceSetup) || (currentView === "service-my-work" && !canRecordOwnWork) || (currentView === "service-skills" && !canManageJobCards && !isAdmin) || (currentView === "service-time" && !canManageJobCards && !canSeeCost && !isAdmin)) {
      setCurrentView("ah-balancer");
    }
  }, [currentView, canViewJobCards, canManageServiceSetup, canRecordOwnWork, canManageJobCards, canSeeCost, isAdmin, serviceLoading]);

  // Redirect away from the sales views without access (KAN-139)
  useEffect(() => {
    if (salesLoading) return;
    if ((["sales-price-calculator", "sales-leads", "sales-price-lists", "sales-targets", "sales-plan", "sales-today", "sales-dashboard"].includes(currentView) && !canUsePriceCalculator) || (currentView === "sales-price-rates" && !canManagePrices)) {
      setCurrentView("ah-balancer");
    }
  }, [currentView, canUsePriceCalculator, canManagePrices, salesLoading]);

  // Redirect away from the marketing views without access (KAN-226)
  useEffect(() => {
    if (!marketingLoading && currentView === "marketing-expo-leads" && !canRecordExpoLeads) setCurrentView("ah-balancer");
  }, [currentView, canRecordExpoLeads, marketingLoading]);

  // Redirect away from the production line without access (KAN-231)
  useEffect(() => {
    if (!productionLoading && currentView === "production-line" && !canViewProduction) setCurrentView("ah-balancer");
  }, [currentView, canViewProduction, productionLoading]);

  // Redirect away from the materials without the production planner role
  useEffect(() => {
    if (!productionLoading && currentView === "materials" && !canManageWorkOrders) setCurrentView("ah-balancer");
  }, [currentView, canManageWorkOrders, productionLoading]);

  // Redirect away from the supermarket without sales or production access
  const canViewSupermarket = canUsePriceCalculator || canViewProduction;
  useEffect(() => {
    if (!salesLoading && !productionLoading && currentView === "supermarket" && !canViewSupermarket) setCurrentView("ah-balancer");
  }, [currentView, canViewSupermarket, salesLoading, productionLoading]);
  const supermarketAccess = useMemo(
    () => ({ canBlock: canUsePriceCalculator, canLead: canAdminSales, canManage: canManageWorkOrders, canPack: canRecordProduction || canManageWorkOrders }),
    [canUsePriceCalculator, canAdminSales, canManageWorkOrders, canRecordProduction]
  );

  // Billing (supermarket phase 3): accounts fills in the Busy invoice; the sales admin sees it too.
  const { canBill, canPrice, loading: billingLoading } = useBillingAccess(isAdmin, loading);
  const canViewBilling = canBill || canPrice;
  useEffect(() => {
    if (!billingLoading && currentView === "billing" && !canViewBilling) setCurrentView("ah-balancer");
  }, [currentView, canViewBilling, billingLoading]);
  // Dealers (supermarket phase 4): a dealer sees only My batteries; the sales admin sees every dealer.
  const { isDealer, canManage: canManageDealers, loading: dealerLoading } = useDealerAccess(isAdmin, loading);
  useEffect(() => {
    if (dealerLoading) return;
    if ((currentView === "my-batteries" && !isDealer) || (currentView === "dealers" && !canManageDealers)) setCurrentView("ah-balancer");
  }, [currentView, isDealer, canManageDealers, dealerLoading]);
  const billingAccess = useMemo(() => ({ canBill, canPrice }), [canBill, canPrice]);

  // Redirect away from inventory/accounting views if user doesn't have permission
  useEffect(() => {
    const restrictedViews = ["inventory", "accounting"];
    if (restrictedViews.includes(currentView) && !loading && !canViewInventory) {
      setCurrentView("ah-balancer");
    }
  }, [currentView, canViewInventory, loading]);

  // Genie sidebar groups (value stream). Each group only appears when it has an item the user may open.
  const navigationGroups = useMemo(() => forDevice(
    [
      {
        id: "dealer",
        label: "My shop",
        breadcrumb: "My shop",
        items: isDealer ? [{ id: "my-batteries", label: "My batteries", description: "Batteries in your shop, register a sale with the signed warranty card, customers to contact" }] : [],
      },
      {
        id: "production",
        label: "Production",
        breadcrumb: "Production",
        items: canViewProduction ? [
          { id: "production-line", label: "Production line", description: "Packs at each stage, work orders against the promised date, the bottleneck (KAN-231)" },
          ...(canManageWorkOrders ? [{ id: "materials", label: "Materials", description: "Stock of cells, BMS and other parts, the material list and the recipe of each battery" }] : []),
          // Sales sees it in the Sales group
          ...(canUsePriceCalculator ? [] : [{ id: "supermarket", label: "Supermarket", description: "Battery stock before packing and finished: load, pack, dispatch, stock held by sales" }]),
        ] : [],
      },
      {
        id: "pack",
        label: "Pack manufacturing",
        breadcrumb: "Pack manufacturing",
        items: canUseJobOptimizer
          ? [
              { id: "ah-balancer", label: "Job Optimizer", description: "Interactive 13SxP Balancer" },
              { id: "pack-balancing", label: "Pack balancing", description: "Same Ah and resistance in every series group (KAN-246)" },
            ]
          : [],
      },
      {
        id: "grading",
        label: "Cell grading",
        breadcrumb: "Grading",
        items: [
          ...(canUseCellGrouping
            ? [
                { id: "cell-grouping", label: "Group cells", description: "Grading report processing" },
                { id: "resume-check", label: "Check before resume", description: "Can a stopped LFP test be resumed?" },
              ]
            : []),
          ...(canAdminGrading
            ? [
                { id: "grading-history", label: "Grading history", description: "Grading runs, inputs and reports (admin)" },
                { id: "unassigned-cells", label: "Unassigned cells (NA)", description: "Find NA cells and improve the grouping rules (admin)" },
              ]
            : []),
        ],
      },
      {
        id: "service",
        label: "Service",
        breadcrumb: "Service",
        items: [
          ...(canRecordOwnWork ? [{ id: "service-my-work", label: "My work", description: "Your jobs for today on your phone: start, finish, mark fixed, call for help" }] : []),
          ...(canViewJobCards
            ? [
                { id: "job-cards", label: "Job cards", description: "Stages, time taken, technicians, spares and labour" },
                { id: "service-andon", label: "Andon board", description: "Live board of job cards in the shop: red abnormal, amber at risk, green on plan" },
                { id: "service-priority", label: "Priority", description: "Job cards ranked by what needs doing first: blocked, then least slack against the promise" },
                { id: "service-technician-day", label: "Technician day", description: "Each technician's planned work for the day, hours booked and warnings; work still to schedule" },
                { id: "service-follow-ups", label: "Follow-ups", description: "Call customers after delivery: all well or a problem, and remind them of advised work" },
                { id: "service-deviations", label: "Deviations", description: "Job cards that ran over their planned time, with reasons" },
                { id: "service-measures", label: "Customer measures", description: "On-time delivery, customer lead time, work vs waiting" },
                { id: "service-problem-solving", label: "Problem solving", description: "Five whys, root cause and countermeasures for deviations and andon calls" },
              ]
            : []),
          ...(canManageJobCards || isAdmin ? [{ id: "service-skills", label: "Technician skills", description: "Skill matrix per problem type, time vs standard, first-time-right and improvement plans" }] : []),
          ...(canManageJobCards || canSeeCost || isAdmin ? [{ id: "service-time", label: "Technician time", description: "Hours available, productive and non-productive hours; cost per hour and earnings for Admin and Accounts" }] : []),
          ...(canManageServiceSetup ? [{ id: "service-setup", label: "Service set-up", description: "Service types, stages, problem types, technicians and shop calendar" }] : []),
        ],
      },
      {
        id: "sales",
        label: "Sales",
        breadcrumb: "Sales",
        items: [
          ...(canUsePriceCalculator ? [{ id: "sales-dashboard", label: "Sales dashboard", description: "kWh and revenue against target, goals on track or at risk, pipeline (KAN-148)" }] : []),
          ...(canUsePriceCalculator ? [{ id: "sales-today", label: "Today", description: "Activities due, goals needing a next step, challenges (KAN-147)" }] : []),
          ...(canUsePriceCalculator ? [{ id: "sales-plan", label: "Plan my month", description: "Goals on your leads toward the month's kWh target; admin approves (KAN-146)" }] : []),
          ...(canUsePriceCalculator ? [{ id: "sales-targets", label: "Targets", description: "Monthly kWh and revenue target against orders won (KAN-145)" }] : []),
          ...(canUsePriceCalculator ? [{ id: "supermarket", label: "Supermarket", description: "Batteries in stock: check an order, block stock for 1 hour, confirm or release" }] : []),
          ...(canViewBilling ? [{ id: "billing", label: "Billing", description: "Batteries that left and are not billed yet; fill in the Busy invoice number" }] : []),
          ...(canManageDealers ? [{ id: "dealers", label: "Dealers", description: "Batteries and customers of each dealer, late follow-ups, warranty cards, dealer logins" }] : []),
          ...(canUsePriceCalculator ? [{ id: "sales-price-lists", label: "Price lists", description: "Choose the lead, tick the batteries, send the price list; price lists sent (KAN-143)" }] : []),
          ...(canUsePriceCalculator ? [{ id: "sales-leads", label: "Leads", description: "Your leads, the batteries they want and their price lists (KAN-141)" }] : []),
          ...(canUsePriceCalculator ? [{ id: "sales-price-calculator", label: "Price calculator", description: "Price of LFP and NMC packs: V × Ah × price per Wh, with 18% GST" }] : []),
          ...(canManagePrices ? [{ id: "sales-price-rates", label: "Price per Wh", description: "LFP and NMC price per Wh and their pack lists (admin)" }] : []),
        ],
      },
      {
        id: "marketing",
        label: "Marketing",
        breadcrumb: "Marketing",
        items: canRecordExpoLeads ? [{ id: "marketing-expo-leads", label: "Expo leads", description: "Record expo visitors: name, mobile, segment, follow-up and notes, with voice typing (KAN-226)" }] : [],
      },
      {
        id: "stores",
        label: "Inventory & accounts",
        breadcrumb: "Inventory & accounts",
        items: canViewInventory
          ? [
              { id: "inventory", label: "Inventory", description: "Stock & Item Directory" },
              { id: "accounting", label: "Accounting", description: "Sales, Purchases & Financials" },
            ]
          : [],
      },
      {
        id: "setup",
        label: "Set-up",
        breadcrumb: "Set-up",
        items: isAdmin ? [{ id: "admin", label: "Admin Studio", description: "Roles & Access Governance" }] : [],
      },
    ].filter((group) => group.items.length > 0),
    touchOnly
  ), [canViewInventory, isAdmin, canUseJobOptimizer, canAdminGrading, canUseCellGrouping, canViewJobCards, canManageJobCards, canManageServiceSetup, canRecordOwnWork, canSeeCost, canUsePriceCalculator, canManagePrices, canRecordExpoLeads, canViewProduction, canManageWorkOrders, canViewBilling, isDealer, canManageDealers, touchOnly]);

  // KAN-112: a page restored after a refresh that is not in the menu (any more) goes to the default page:
  // Job Optimizer when the person may use it (KAN-168), else the first page in their menu (on a phone or
  // tablet, KAN-114, the first page they may use there).
  const accessLoading = loading || groupingLoading || serviceLoading || salesLoading || marketingLoading || productionLoading || optimizerLoading || billingLoading || dealerLoading;
  useEffect(() => {
    if (accessLoading) return;
    if (navigationGroups.some((g) => g.items.some((i) => i.id === currentView))) return;
    const fallback = landingView(navigationGroups, touchOnly);
    if (fallback && fallback !== currentView) setCurrentView(fallback);
  }, [currentView, navigationGroups, accessLoading, touchOnly]);
  const allowedHere = viewAllowedOnDevice(currentView, touchOnly);

  const navigationItems = useMemo(() => navigationGroups.flatMap((group) => group.items), [navigationGroups]);

  const shellUser = {
    name: currentUser?.user_metadata?.full_name || currentUser?.email || "",
    roleLabel: ROLE_METADATA[userRole]?.label || userRole || "User",
    place: currentBranch ? currentBranch.name : "",
  };

  // In-page notices instead of browser pop-ups (NFR-APP-009 rules 9 and 11, KAN-107).
  const [shellNotice, setShellNotice] = useState(null);
  const handleSignOut = async () => {
    try {
      await auth.signOut(); // the login wrapper reacts to the auth change
    } catch (error) {
      console.error("Logout error:", error);
      setShellNotice({ title: "Could not sign out", next: "Next: check the network, then tap Sign out again." });
    }
  };

  const filteredCommands = useMemo(() => {
    if (!commandQuery.trim()) return navigationItems;
    const normalized = commandQuery.toLowerCase();
    return navigationItems.filter(
      (item) =>
        item.label.toLowerCase().includes(normalized) ||
        item.description.toLowerCase().includes(normalized)
    );
  }, [commandQuery, navigationItems]);

  const handleCommandClose = useCallback(() => {
    setCommandOpen(false);
    setCommandQuery("");
  }, []);

  useEffect(() => {
    const keyHandler = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen((prev) => !prev);
      }
      if (event.key === "Escape") {
        handleCommandClose();
      }
    };

    window.addEventListener("keydown", keyHandler);
    return () => {
      window.removeEventListener("keydown", keyHandler);
    };
  }, [handleCommandClose]);

  // Show loading state while checking admin status
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-genie-app">
        <div className="text-center space-y-3">
          <div className="mx-auto h-12 w-12 rounded-full border-2 border-genie-border flex items-center justify-center">
            <span className="h-6 w-6 rounded-full border-2 border-genie-primary border-t-transparent animate-spin"></span>
          </div>
          <p className="text-genie-text-secondary text-sm">Checking permissions…</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <PullToRefresh onRefresh={refreshPage} />
      <GenieShell
        groups={navigationGroups}
        currentView={currentView}
        onSelect={openMenuView}
        user={shellUser}
        onSignOut={handleSignOut}
        topBarRight={
          <div className="flex items-center gap-3">
            {canInstall && (
              <button
                type="button"
                className="genie-btn-secondary whitespace-nowrap"
                title="Install Genie on this device as an app"
                onClick={() => (installHelp ? setShellNotice(installHelpNotice(installHelp)) : install())}
              >
                Install app
              </button>
            )}
            {currentBranch && (
              <div className="hidden items-center gap-2 rounded-full bg-genie-muted px-4 py-2 text-sm md:flex">
                <span className="text-xs font-medium text-genie-text-secondary">Branch</span>
                <span className="font-medium text-genie-text">
                  {currentBranch.name}
                  {currentBranch.organizationName ? ` • ${currentBranch.organizationName}` : ""}
                </span>
                {branchLoading && <span className="h-2 w-2 rounded-full bg-genie-accent animate-pulse" aria-hidden="true"></span>}
              </div>
            )}
            <button
              onClick={() => setCommandOpen(true)}
              className="hidden items-center gap-2 rounded-full bg-genie-muted px-4 py-2 text-sm font-medium text-genie-text-secondary transition hover:text-genie-text sm:flex"
            >
              <span>Quick command</span>
              <code className="rounded-md bg-genie-surface px-2 py-0.5 text-xs">Ctrl + K</code>
            </button>
          </div>
        }
      >
        {shellNotice && (
          <div className="mb-4">
            <KindNotice title={shellNotice.title} next={shellNotice.next} actions={<KindNoticeButton onClick={() => setShellNotice(null)}>Close</KindNoticeButton>} />
          </div>
        )}
        <AnimatePresence mode="wait">
          <motion.div
            key={`${currentView}:${refreshKey}`}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            transition={{ duration: 0.28, ease: "easeOut" }}
            className="w-full"
          >
            {!allowedHere && !(loading || groupingLoading || serviceLoading) && <KindNotice title={LAPTOP_ONLY_NOTICE.title} next={LAPTOP_ONLY_NOTICE.next} />}
            {!accessLoading && navigationItems.length === 0 && (
              <KindNotice title="No pages for you yet" next="Next: ask your administrator to give your role access in Admin Studio, then sign in again." />
            )}
            {currentView === "ah-balancer" && allowedHere && canUseJobOptimizer && <App />}
            {currentView === "pack-balancing" && allowedHere && canUseJobOptimizer && <PackBalancing />}
            {currentView === "cell-grouping" && allowedHere && canUseCellGrouping && (
              <CellGrouping
                canManageRules={canManageRules}
                canProcessReports={canProcessReports}
                loadRules={cellGrouping.getPublishedRules}
                publishRules={cellGrouping.publishRules}
                officeNetwork={officeNetwork}
                recordRun={cellGrouping.recordRun}
                reruns={naReruns}
              />
            )}
            {currentView === "resume-check" && allowedHere && canUseCellGrouping && (
              <ResumeCheck loadRules={cellGrouping.getPublishedRules} publishRules={canManageRules ? cellGrouping.publishRules : undefined} />
            )}
            {currentView === "grading-history" && allowedHere && canAdminGrading && (
              <GradingHistory listRuns={cellGrouping.listRuns} fileUrl={cellGrouping.runFileUrl} />
            )}
            {currentView === "unassigned-cells" && allowedHere && canAdminGrading && (
              <UnassignedCells
                listRuns={cellGrouping.listRuns}
                runFileText={cellGrouping.runFileText}
                loadRules={cellGrouping.getPublishedRules}
                publishRules={canManageRules ? cellGrouping.publishRules : undefined}
              />
            )}
            {currentView === "job-cards" && canViewJobCards && (
              <JobCards key={jobCardCustomer ? `lead-${jobCardCustomer.phone}` : "cards"} api={vehicleService} access={serviceAccess} branchId={currentBranch?.id ?? null} initialUnitTag={scannedUnitTag} initialCustomer={jobCardCustomer} />
            )}
            {currentView === "service-andon" && canViewJobCards && <AndonBoard api={vehicleService} access={serviceAccess} />}
            {currentView === "service-priority" && canViewJobCards && <PriorityBoard api={vehicleService} access={serviceAccess} />}
            {currentView === "service-technician-day" && canViewJobCards && <TechnicianDay api={vehicleService} access={serviceAccess} />}
            {currentView === "service-my-work" && canRecordOwnWork && <MyWork api={vehicleService} access={serviceAccess} />}
            {currentView === "service-follow-ups" && canViewJobCards && <FollowUps api={vehicleService} access={serviceAccess} />}
            {currentView === "service-deviations" && canViewJobCards && <DeviationsReport api={vehicleService} access={serviceAccess} />}
            {currentView === "service-problem-solving" && canViewJobCards && <ProblemSolving api={vehicleService} access={serviceAccess} />}
            {currentView === "service-measures" && canViewJobCards && <CustomerMeasures api={vehicleService} />}
            {currentView === "service-skills" && (canManageJobCards || isAdmin) && <TechnicianSkills api={vehicleService} access={serviceAccess} />}
            {currentView === "service-time" && (canManageJobCards || canSeeCost || isAdmin) && <TechnicianTime api={vehicleService} access={serviceAccess} />}
            {currentView === "service-setup" && canManageServiceSetup && (
              <ServiceSetup api={vehicleService} branchId={currentBranch?.id ?? null} />
            )}
            {currentView === "sales-price-calculator" && canUsePriceCalculator && <PriceCalculator api={priceCalculator} />}
            {currentView === "sales-price-rates" && canManagePrices && <PriceRates api={priceCalculator} />}
            {currentView === "sales-leads" && canUsePriceCalculator && currentUser && (
              <Leads key={leadToOpen ?? "list"} api={salesLeads} me={{ id: currentUser.id, name: currentUser.user_metadata?.full_name || currentUser.email || "" }} isAdmin={canAdminSales} initial={leadToOpen ? { openLeadId: leadToOpen } : undefined}
                onMakeJobCard={canViewJobCards && canManageJobCards ? (customer) => { setJobCardCustomer(customer); openView("job-cards"); } : undefined}
                onSetGoal={(leadId, month) => { setPlanMonth(month); setPlanToReview(null); setGoalLead(leadId); openView("sales-plan"); }}
                onReviewPlan={canAdminSales ? (ownerId, month) => { setPlanMonth(month); setGoalLead(null); setPlanToReview(ownerId); openView("sales-plan"); } : undefined} />
            )}
            {currentView === "sales-dashboard" && canUsePriceCalculator && currentUser && (
              <SalesDashboard api={salesDashboard} me={{ id: currentUser.id, name: currentUser.user_metadata?.full_name || currentUser.email || "" }} isAdmin={canAdminSales} />
            )}
            {currentView === "sales-today" && canUsePriceCalculator && currentUser && (
              <Today api={salesActivities} me={{ id: currentUser.id, name: currentUser.user_metadata?.full_name || currentUser.email || "" }} isAdmin={canAdminSales} />
            )}
            {currentView === "sales-plan" && canUsePriceCalculator && currentUser && (
              <GoalPlan key={goalLead ?? planToReview ?? "plan"} api={salesGoals} me={{ id: currentUser.id, name: currentUser.user_metadata?.full_name || currentUser.email || "" }} isAdmin={canAdminSales} initial={goalLead ? { leadId: goalLead, month: planMonth } : planToReview ? { review: planToReview, month: planMonth } : undefined} />
            )}
            {currentView === "sales-targets" && canUsePriceCalculator && currentUser && (
              <Targets api={salesTargets} me={{ id: currentUser.id, name: currentUser.user_metadata?.full_name || currentUser.email || "" }} isAdmin={canAdminSales} />
            )}
            {currentView === "sales-price-lists" && canUsePriceCalculator && currentUser && (
              <PriceLists
                api={salesLeads}
                me={{ id: currentUser.id, name: currentUser.user_metadata?.full_name || currentUser.email || "" }}
                isAdmin={canAdminSales}
                onOpenLead={(id) => {
                  setLeadToOpen(id);
                  openView("sales-leads");
                }}
              />
            )}
            {currentView === "marketing-expo-leads" && canRecordExpoLeads && currentUser && (
              <ExpoLeads api={expoLeads} me={{ id: currentUser.id, name: currentUser.user_metadata?.full_name || currentUser.email || "" }} isAdmin={canAdminMarketing} />
            )}
            {currentView === "materials" && canManageWorkOrders && <Materials api={materials} />}
            {currentView === "supermarket" && canViewSupermarket && <Supermarket api={supermarket} access={supermarketAccess} meId={currentUser?.id ?? null} />}
            {currentView === "billing" && canViewBilling && <Billing api={billing} access={billingAccess} />}
            {currentView === "my-batteries" && isDealer && <MyBatteries api={dealers} />}
            {currentView === "dealers" && canManageDealers && <Dealers api={dealers} />}
            {currentView === "production-line" && canViewProduction && <ProductionLine api={production} isAdmin={canAdminProduction} canRecord={canRecordProduction} canManageOrders={canManageWorkOrders} />}
            {currentView === "inventory" && <InventoryManagement />}
            {currentView === "accounting" && <AccountingDashboard />}
            {currentView === "admin" && isAdmin ? (
              <AdminPanel />
            ) : null}
          </motion.div>
        </AnimatePresence>
      </GenieShell>

      <AnimatePresence>
        {commandOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/40 backdrop-blur-md px-4 pt-32"
          >
            <motion.div
              initial={{ scale: 0.98, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.98, opacity: 0 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className="glass-panel w-full max-w-xl overflow-hidden"
            >
              <div className="border-b border-white/10 bg-white/65 px-5 py-4 backdrop-blur">
                <div className="flex items-center gap-3">
                  <input
                    autoFocus
                    value={commandQuery}
                    onChange={(event) => setCommandQuery(event.target.value)}
                    placeholder="Search destinations or actions…"
                    className="w-full bg-transparent text-base text-foreground placeholder:text-muted-foreground focus:outline-none"
                  />
                  <button
                    onClick={handleCommandClose}
                    className="rounded-full border border-white/30 bg-white/40 px-2.5 py-1 text-xs uppercase text-muted-foreground"
                  >
                    Esc
                  </button>
                </div>
              </div>

              <div className="max-h-72 overflow-y-auto px-2 py-3">
                {filteredCommands.length === 0 ? (
                  <div className="px-4 py-8 text-center text-sm text-muted-foreground">
                    No matches. Try a different keyword.
                  </div>
                ) : (
                  filteredCommands.map((item) => {
                    const isActive = currentView === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => {
                          openMenuView(item.id);
                          handleCommandClose();
                        }}
                        className={`flex w-full flex-col items-start gap-1 rounded-xl px-4 py-3 text-left transition ${
                          isActive
                            ? "bg-accent/20 text-accent-foreground"
                            : "hover:bg-muted hover:text-foreground"
                        }`}
                      >
                        <span className="text-sm font-medium">{item.label}</span>
                        <span className="text-xs text-muted-foreground">{item.description}</span>
                      </button>
                    );
                  })
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

export default MainApp;
