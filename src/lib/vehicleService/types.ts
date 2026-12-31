import type { NonProductiveReason, TechnicianCost, TechnicianLeave, TechnicianTimeData } from './technicianTime.ts';
import type { SkillLevel, SkillLevelRecord, SkillPlan, SkillPlanInput, SkillWorkData } from './skills.ts';

/** Rows of the vehicle service tables (database/schema/tables). */

export type JobCardStatus = 'open' | 'completed' | 'closed';
export type ProblemStatus = 'open' | 'fixed' | 'not_fixed';
/** Where an open job card is in the service process (set only through setPhase). */
export type JobCardPhase = 'inspection' | 'quotation' | 'planning' | 'scheduled' | 'in_service';
export type ProblemSource = 'customer' | 'inspection';
/** KAN-126: general service package / problem attending only / field service. */
export type VisitKind = 'general' | 'problem' | 'field';
/** action_pending / action_done only on a check with an action (KAN-125). */
export type CheckResult = 'ok' | 'not_ok' | 'na' | 'action_pending' | 'action_done';

export type RegistrationType = 'registered' | 'unregistered';
export type UnitKind = 'battery_pack' | 'controller' | 'charger' | 'motor' | 'other';

/** A vehicle: registered (RTO number) or unregistered (chassis number). Numbers are stored normalised. */
export interface Vehicle {
  id: string;
  registration_type: RegistrationType;
  reg_no: string | null;
  chassis_no: string | null;
  make_model: string | null;
  notes: string | null;
}

/** A serviced unit (battery pack, controller, ...) identified by our sticker tag. */
export interface Unit {
  id: string;
  /** U-000001 (app) or the number of a pre-printed sticker. Never changes. */
  tag_no: string;
  kind: UnitKind;
  manufacturer_serial: string | null;
  description: string | null;
  /** The vehicle it came from, if any. */
  vehicle_id: string | null;
  notes: string | null;
  /** null = the app-generated sticker has not been printed yet. */
  label_printed_at: string | null;
}

/** Fields for a new vehicle or unit (the database fills in the rest). */
export type VehicleDraft = Pick<Vehicle, 'registration_type' | 'reg_no' | 'chassis_no' | 'make_model'>;
export type UnitDraft = Pick<Unit, 'kind' | 'manufacturer_serial' | 'description'> & { tag_no?: string | null; vehicle_id?: string | null };

/** Kind of job card: vehicle / electronics / battery service (vs_service_types). */
export interface ServiceType {
  id: string;
  name: string;
  /** Number prefix: VS-2026-0001. */
  code: string;
  /** Phases this type goes through, in process order. */
  phases: JobCardPhase[];
  /** The job card needs a vehicle registration number. */
  needs_vehicle: boolean;
  /** The job card needs a unit (vs_units, identified by its sticker tag). */
  needs_serial: boolean;
  /** Overrun allowed before a stage, problem or phase counts as a deviation (%). */
  deviation_tolerance_pct: number;
  /** Labour rate per hour for quotations (KAN-91); null = not set. */
  labour_rate: number | null;
  /** GST % on quoted labour. */
  labour_gst_pct: number;
  /** Priority board: At risk when slack is below this many shop working hours (KAN-92). */
  at_risk_buffer_hours: number;
  /** KAN-102: comeback window after delivery, and follow-up delay (null = no follow-up), in days. */
  comeback_days: number;
  follow_up_days: number | null;
  /** KAN-109 skill matrix: minimum jobs, % within standard and % first-time-right for a suggested level 3, over this many days. */
  skill_min_jobs: number;
  skill_on_standard_pct: number;
  skill_first_time_pct: number;
  skill_period_days: number;
  /** KAN-123: technicians pick spares from the price list during the repair (electronics). */
  spares_at_repair: boolean;
  /** KAN-126: job cards have a visit kind (vehicle service). */
  uses_visit_kinds?: boolean;
  sort_order: number;
  active: boolean;
}

/** Problem catalog entry: its checklist is in ChecklistItem (problem_type_id = id). */
export interface ProblemType {
  id: string;
  service_type_id: string;
  name: string;
  description: string | null;
  standard_hours: number | null;
  /** Default for new problems: needs an analysis before quoting (KAN-103). */
  needs_analysis: boolean;
  analysis_hours: number | null;
  /** Default for new problems: outsourced to a vendor, usual days away (KAN-92). */
  is_outsourced: boolean;
  outsource_days: number | null;
  /** New problems of this type need no spares: spares start as in hand (KAN-104). */
  no_spares_needed: boolean;
  /** The kind of unit this problem type is for (charger, controller, ...); null = every kind (KAN-122). */
  unit_kind: UnitKind | null;
  /** Fixed labour charge; null = estimated hours × the service type's labour rate (KAN-122). */
  labour_charge: number | null;
  /** KAN-126: the general service package of its service type (labour charge = package price). */
  is_package?: boolean;
  /** KAN-127: the field visit charge of its service type (labour charge = travel fee), added to every field service card. */
  is_field_fee?: boolean;
  active: boolean;
}

/** A standard spare of a problem type, copied into quotations (KAN-91). */
export interface ProblemTypeSpare {
  id: string;
  problem_type_id: string;
  description: string;
  part_no: string | null;
  quantity: number;
  unit_price: number;
  gst_pct: number;
  sort_order: number;
}

export type QuoteLineKind = 'spare' | 'labour';

/** A quotation line being prepared (spare: quantity × unit price; labour: hours × rate). */
export interface QuoteLine {
  id: string;
  job_card_id: string;
  problem_id: string;
  kind: QuoteLineKind;
  description: string;
  part_no: string | null;
  quantity: number;
  unit_price: number;
  gst_pct: number;
  /** quantity × unit price, rounded to paise (set by the database). */
  amount: number;
  sort_order: number;
}

/** A line inside an issued quotation (snapshot). */
export interface IssuedQuoteLine {
  problem_id: string;
  kind: QuoteLineKind;
  description: string;
  part_no: string | null;
  quantity: number;
  unit_price: number;
  gst_pct: number;
  amount: number;
  gst_amount: number;
}

/** An issued quotation version (QT-<job card no>[/n]). */
export interface Quotation {
  id: string;
  job_card_id: string;
  version: number;
  quote_no: string;
  expected_delivery_at: string;
  notes: string | null;
  /** KAN-241: availability told to the customer (missing on quotations issued before it). */
  problems: Array<{ id: string; description: string; spares_state?: SparesState; spares_eta?: string | null; outsourced?: boolean }>;
  lines: IssuedQuoteLine[];
  subtotal: number;
  gst_total: number;
  total: number;
  issued_at: string;
}

export type ProblemApproval = 'pending' | 'approved' | 'declined';

export type AnswerFormat = 'ok' | 'yes_no';

/** Checklist item of a problem type; problem_type_id null = the general checklist of service_type_id. */
export interface ChecklistItem {
  id: string;
  problem_type_id: string | null;
  /** Set only on general checklist items. */
  service_type_id: string | null;
  /** General checklist only: the kind of unit the check is for; null = every kind (KAN-122). */
  unit_kind: UnitKind | null;
  label: string;
  /** General checklist only: what to do when the check is not right (e.g. Charge the battery); null = a plain check (KAN-125). */
  action_label?: string | null;
  /** KAN-126: the visit kinds the check is for; null = every visit. */
  visit_kinds?: VisitKind[] | null;
  /** How it is answered: OK / Not OK (default), or a question answered Yes / No. */
  answer_format?: AnswerFormat;
  /** Question only: the answer that means a problem (stored as not_ok). */
  problem_answer?: 'yes' | 'no' | null;
  /** The technician must add a photo when the check is a problem. */
  photo_when_not_ok?: boolean;
  sort_order: number;
  active: boolean;
}

/** One inspection check on a job card: for a problem, or general (problem_id null). */
export interface JobCardCheck {
  id: string;
  job_card_id: string;
  problem_id: string | null;
  checklist_item_id: string | null;
  label: string;
  sort_order: number;
  result: CheckResult | null;
  notes: string | null;
  /** The problem raised from this (Not OK, general) check. */
  raised_problem_id: string | null;
  checked_at: string | null;
  /** Technician who answered it from My work (KAN-110); null when answered by an advisor. */
  technician_id?: string | null;
  /** Copied from the checklist item: what to do when the check is not right (KAN-125). */
  action_label?: string | null;
  /** How it is answered: OK / Not OK (default), or a question answered Yes / No. */
  answer_format?: AnswerFormat;
  /** Question only: the answer that means a problem (stored as not_ok). */
  problem_answer?: 'yes' | 'no' | null;
  /** The technician must add a photo when the check is a problem. */
  photo_when_not_ok?: boolean;
  /** Photo of the problem (private storage), only with not_ok. */
  photo_path?: string | null;
}

/** A check action a technician started and has not finished yet (e.g. charging), for My work (KAN-125). */
export interface MyPendingAction {
  check: JobCardCheck;
  card: Pick<JobCard, 'id' | 'job_card_no'>;
}

export interface ServiceStage {
  id: string;
  service_type_id: string;
  name: string;
  sort_order: number;
  active: boolean;
  /** Usual time for this stage on a job card (per problem); null = no target. */
  standard_minutes: number | null;
  /** A stage the technician runs on a problem, shown on My work (KAN-106). */
  technician_stage: boolean;
  /** The stage that times the job card's inspection; one per service type (KAN-110). */
  inspection_stage?: boolean;
}

/** Longest a job card should stay in a phase (clock hours). No row = no limit. */
export interface PhaseLimit {
  service_type_id: string;
  phase: JobCardPhase;
  limit_hours: number;
}

/** Opening hours of one ISO weekday (1 = Monday … 7 = Sunday); times as 'HH:MM[:SS]'. No row = closed. */
export interface ShopHours {
  weekday: number;
  opens: string;
  closes: string;
  break_start: string | null;
  break_end: string | null;
}

export interface ShopHoliday {
  /** YYYY-MM-DD */
  holiday: string;
  name: string;
}

/** A shop calendar (KAN-100); branch_id null = the default for all branches. */
export interface ShopCalendar {
  id: string;
  branch_id: string | null;
  time_zone: string;
  hours: ShopHours[];
  holidays: ShopHoliday[];
}

export interface BranchSummary {
  id: string;
  name: string;
}

/** When an open job card entered and left a phase (written by the database). */
export interface PhaseLogEntry {
  id: string;
  job_card_id: string;
  phase: JobCardPhase;
  entered_at: string;
  /** null = the job card is in this phase now. */
  left_at: string | null;
}

/** analysis: analysis time over budget; quote: actual charges over the quoted total (KAN-103). */
export type DeviationKind = 'stage' | 'problem' | 'phase' | 'delivery' | 'analysis' | 'quote';

export interface DeviationReason {
  id: string;
  name: string;
  sort_order: number;
  active: boolean;
}

/** A job card went past its plan; kept up to date by the database. */
export interface Deviation {
  id: string;
  job_card_id: string;
  kind: DeviationKind;
  /** Stage deviations: the stage; problem_id is set when the stage time was for one problem. */
  stage_id: string | null;
  problem_id: string | null;
  phase: JobCardPhase | null;
  planned_minutes: number;
  actual_minutes: number;
  over_minutes: number;
  /** Kind quote: quoted total and actual charges incl. GST (the minutes are 0). */
  planned_amount?: number | null;
  actual_amount?: number | null;
  detected_at: string;
  /** null = not explained yet; the job card can't be closed. */
  reason_id: string | null;
  note: string | null;
  explained_at: string | null;
}

/** A deviation with its job card, stage and problem names, for the report. */
export interface DeviationRow extends Deviation {
  job_card_no: string | null;
  customer_name: string | null;
  service_type_id: string | null;
  stage_name: string | null;
  problem_description: string | null;
  /** Problem-solving records this deviation is linked to (KAN-97). */
  kaizen_ids: string[];
}

/** A call for help on a job card (TPS andon). Open until resolved. */
export interface AndonCall {
  id: string;
  job_card_id: string;
  problem_id: string | null;
  reason_id: string;
  note: string | null;
  raised_at: string;
  acknowledged_at: string | null;
  resolved_at: string | null;
  resolution: string | null;
}

/** An andon call with its job card, for the report. */
export interface AndonCallRow extends AndonCall {
  job_card_no: string | null;
  service_type_id: string | null;
}

/** An open job card (or completed, not delivered yet) with what the andon board needs. */
export interface BoardItem {
  card: JobCard;
  stageLogs: StageLog[];
  problems: Problem[];
  /** The phase visit in progress (open cards). */
  phaseEntry: PhaseLogEntry | null;
  unexplainedDeviations: number;
  openCalls: AndonCall[];
  /** Time of the latest delivery revision, and of the latest andon call raised (KAN-99). */
  lastRevisionAt: string | null;
  lastAndonAt: string | null;
  contacts: CustomerContact[];
  /** Recorded waiting reason in progress (KAN-92). */
  wait: JobCardWait | null;
  /** KAN-127: the field visit carry list (field service cards). */
  carryItems?: CarryItem[];
}

/** KAN-127: a tool or spare the field technician takes to the site, ticked as packed. */
export interface CarryItem {
  id: string;
  job_card_id: string;
  label: string;
  quantity: number;
  packed_at: string | null;
  packed_by: string | null;
  created_at: string;
}

/** KAN-127: what a customer signature on the phone is for (KAN-128 / KAN-129 use the others). */
export type SignaturePurpose = 'pick_up' | 'quotation_approval' | 'field_check' | 'handover';

/** KAN-127: a customer signature drawn on the phone; never changed. */
export interface Signature {
  id: string;
  job_card_id: string;
  purpose: SignaturePurpose;
  signer_name: string;
  /** PNG data URL. */
  image: string;
  signed_at: string;
  recorded_by: string | null;
}

/** A signature being taken: who signs and the drawing. */
export interface SignatureInput {
  name: string;
  image: string;
}

/** A vehicle make and model on the list kept in Service set-up (KAN-239); retired = active false, never deleted. */
export interface VehicleModel {
  id: string;
  name: string;
  active: boolean;
}

/** An outside vendor for outsourced work (KAN-92). */
export interface Vendor {
  id: string;
  name: string;
  contact_name: string | null;
  phone: string | null;
  /** Usual turnaround in days; suggests the due date when sending work out. */
  usual_days: number | null;
  active: boolean;
}

export interface WaitingReason {
  id: string;
  name: string;
  sort_order: number;
  active: boolean;
}

/** A recorded waiting period of an open job card; ended when work starts or the card leaves Open. */
export interface JobCardWait {
  id: string;
  job_card_id: string;
  reason_id: string;
  note: string | null;
  started_at: string;
  ended_at: string | null;
}

/** Spares readiness of a problem, by hand (inventory is not connected). */
export type SparesState = 'not_checked' | 'in_hand' | 'to_order' | 'ordered' | 'not_available';

export type ContactChannel = 'phone' | 'whatsapp' | 'sms' | 'email' | 'in_person';

/** A contact with the customer about a job card (KAN-99). Kept, not edited. */
export interface CustomerContact {
  id: string;
  job_card_id: string;
  contacted_at: string;
  channel: ContactChannel;
  reached: boolean;
  note: string;
  /** update = during the job (KAN-99); follow_up = after delivery (KAN-102). */
  purpose?: 'update' | 'follow_up';
  /** Follow-up outcome when reached. */
  outcome?: FollowUpOutcome | null;
}

export type FollowUpOutcome = 'all_well' | 'problem';
export type ComebackState = 'suggested' | 'confirmed' | 'dismissed';

/** The earlier problem a comeback repeats (KAN-102). */
export interface ComebackSource {
  problem_id: string;
  description: string;
  job_card_id: string;
  job_card_no: string;
  delivered_at: string | null;
}

/** KAN-115: an approved problem of an earlier completed or closed job card of the same vehicle or unit. */
export interface ReworkCandidate {
  problem_id: string;
  description: string;
  problem_type: string | null;
  job_card_id: string;
  job_card_no: string;
  delivered_at: string | null;
  completed_at: string | null;
}

/** A delivered job card whose follow-up is due (KAN-102). */
export interface FollowUpItem {
  card: Pick<JobCard, 'id' | 'job_card_no' | 'customer_name' | 'customer_phone' | 'service_type_id' | 'delivered_at'>;
  /** When the follow-up is due (delivery + the service type's follow-up days). */
  dueAt: string;
  /** Follow-up contacts so far, oldest first. */
  attempts: CustomerContact[];
  /** Advised work: problems the customer declined. */
  advised: string[];
}

/** A countermeasure against a root cause: owner and due date, then done, then checked for effect. */
export interface Countermeasure {
  id: string;
  kaizen_id: string;
  action: string;
  owner: string;
  due_date: string;
  done_at: string | null;
  done_note: string | null;
  /** When to check whether it worked. */
  check_on: string | null;
  checked_at: string | null;
  effective: boolean | null;
  check_note: string | null;
}

/** A problem-solving record (TPS kaizen): problem, five whys, root cause, countermeasures. */
export interface Kaizen {
  id: string;
  kaizen_no: number;
  title: string;
  problem_statement: string | null;
  service_type_id: string | null;
  whys: string[];
  root_cause: string | null;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  close_note: string | null;
  countermeasures: Countermeasure[];
  /** Number of linked deviations and andon calls. */
  linkCount: number;
}

/** A deviation or andon call linked to a record, with its job card. */
export interface KaizenLink {
  id: string;
  deviation: (Deviation & { job_card_no: string | null; customer_name: string | null }) | null;
  andonCall: (AndonCall & { job_card_no: string | null; customer_name: string | null }) | null;
  /** KAN-102: a problem (both sides of a comeback). */
  problem?: (Pick<Problem, 'id' | 'description' | 'job_card_id'> & { job_card_no: string | null; customer_name: string | null }) | null;
}

export type KaizenDraft = Partial<Pick<Kaizen, 'title' | 'problem_statement' | 'service_type_id' | 'whys' | 'root_cause'>> & { id?: string };
export type CountermeasureDraft = Partial<Omit<Countermeasure, 'kaizen_id'>> & { kaizen_id: string };

/** A job card's deviations and andon calls, for linking to a record. */
export interface JobCardIssues {
  card: Pick<JobCard, 'id' | 'job_card_no' | 'customer_name'>;
  deviations: Deviation[];
  andonCalls: AndonCall[];
}

export interface DeviationFilters {
  from?: string;
  to?: string;
  serviceTypeId?: string;
  kind?: DeviationKind | '';
  /** A reason id, or 'none' for deviations without a reason. */
  reasonId?: string;
}

export interface Technician {
  id: string;
  name: string;
  phone: string | null;
  branch_id: string | null;
  active: boolean;
  /** Service types the technician works on. */
  service_type_ids: string[];
  /** The technician's login, for My work (KAN-106); null = not linked. */
  user_id: string | null;
}

export interface JobCard {
  id: string;
  job_card_no: string;
  /** Fixed once the job card is created. */
  service_type_id: string;
  /** KAN-126: set when the service type uses visit kinds; changed only with setVisitKind. */
  visit_kind?: VisitKind | null;
  branch_id: string | null;
  customer_contact_id: string | null;
  customer_name: string;
  customer_phone: string | null;
  vehicle_id: string | null;
  unit_id: string | null;
  /** Embedded from vs_vehicles / vs_units by listJobCards and getJobCard. */
  vehicle?: Vehicle | null;
  unit?: Unit | null;
  odometer_km: number | null;
  received_at: string;
  /** Delivery promised when the vehicle came in. */
  expected_delivery_at: string | null;
  /** Firm promise confirmed with the customer's approval (KAN-91); set only through confirmQuotation. On-time is measured against it. */
  firm_delivery_at?: string | null;
  firm_set_at?: string | null;
  /** Latest revised promise; set only through reviseDelivery. */
  revised_delivery_at: string | null;
  /** When the vehicle was handed over; set only through recordDelivery. */
  delivered_at: string | null;
  status: JobCardStatus;
  phase: JobCardPhase;
  notes: string | null;
  completed_at: string | null;
  closed_at: string | null;
  /** KAN-113: why an administrator closed it without a delivery. */
  closed_without_delivery_reason?: string | null;
  /** KAN-123: spares the customer agreed to, in rupees incl. GST; null = no limit. */
  spares_limit?: number | null;
  created_at: string;
  /** KAN-110: who does the inspection and when (set through assignInspection); done by them on My work. */
  inspection_technician_id?: string | null;
  inspection_planned_start_at?: string | null;
  inspection_planned_end_at?: string | null;
  inspection_done_at?: string | null;
  /** KAN-127: field service site; the address is required on a field service card. */
  site_address?: string | null;
  site_contact?: string | null;
  /** KAN-127: field service not solved on site; set only through pickUpVehicle. */
  picked_up_at?: string | null;
  picked_up_by?: string | null;
  pick_up_reason?: string | null;
}

/** Fields the service advisor fills in on a job card. */
export type JobCardInput = Pick<
  JobCard,
  | 'customer_name'
  | 'customer_phone'
  | 'odometer_km'
  | 'received_at'
  | 'expected_delivery_at'
  | 'notes'
> & { branch_id?: string | null; service_type_id?: string; vehicle_id?: string | null; unit_id?: string | null; spares_limit?: number | null; visit_kind?: VisitKind | null; site_address?: string | null; site_contact?: string | null };

export interface Problem {
  id: string;
  job_card_id: string;
  description: string;
  diagnosis: string | null;
  technician_id: string | null;
  status: ProblemStatus;
  sort_order: number;
  problem_type_id: string | null;
  source: ProblemSource;
  /** Planned hours (defaults from the problem type's standard hours). */
  estimated_hours: number | null;
  /** Customer decision (KAN-91); declined = advised work. Set only through decideProblem / issueQuotation. */
  approval: ProblemApproval;
  approval_via: ContactChannel | null;
  approval_note: string | null;
  approval_at: string | null;
  approval_quotation_id: string | null;
  /** Triage (KAN-103): needs an analysis before quoting; defaults from the problem type. */
  needs_analysis: boolean;
  /** Analysis time budget, hours of shop working time. */
  analysis_hours: number | null;
  /** Set only through startAnalysis / finishAnalysis. */
  analysis_technician_id: string | null;
  analysis_started_at: string | null;
  analysis_done_at: string | null;
  findings: string | null;
  /** Readiness (KAN-92): spares by hand; ordered needs spares_eta. */
  spares_state: SparesState;
  spares_eta: string | null;
  spares_note: string | null;
  /** Done by an outside vendor; ready when returned. Defaults from the problem type. */
  outsourced: boolean;
  outsource_vendor_id: string | null;
  outsource_sent_at: string | null;
  outsource_due_at: string | null;
  outsource_returned_at: string | null;
  /** KAN-102: matched earlier problem (same vehicle/unit and type, within the comeback window). */
  comeback_of_problem_id?: string | null;
  comeback_state?: ComebackState | null;
  comeback_note?: string | null;
  /** KAN-93: scheduled to technician_id; set only through scheduleProblem. */
  planned_start_at?: string | null;
  planned_end_at?: string | null;
}

export interface StageLog {
  id: string;
  job_card_id: string;
  stage_id: string;
  problem_id: string | null;
  technician_id: string | null;
  started_at: string;
  ended_at: string | null;
  notes: string | null;
}

export interface Spare {
  id: string;
  job_card_id: string;
  problem_id: string;
  /** Free text (KAN-94). */
  description: string;
  part_no: string | null;
  quantity: number;
  unit_price: number;
  /** GST % (KAN-103). */
  gst_pct: number;
  /** Set only on spares taken from inventory before KAN-94; removing one returns its stock. */
  item_id: string | null;
  location_id: string | null;
  inventory_transaction_id: string | null;
  /** KAN-123: set when a technician fitted it from the price list during the repair. */
  price_list_id?: string | null;
}

/** KAN-123: a spare on the price list of a service type and component (unit kind; null = all). */
export interface ComponentSpare {
  id: string;
  service_type_id: string;
  unit_kind: UnitKind | null;
  description: string;
  part_no: string | null;
  unit_price: number;
  gst_pct: number;
  active: boolean;
}

/** KAN-123: what happened when a technician fitted a spare. */
export interface AddMySpareResult {
  /** False when it would cross the job card's spares limit; an andon call then went to the advisor. */
  added: boolean;
  limit: number | null;
  /** Spares on the job card so far, incl. GST. */
  used: number;
  /** This spare, incl. GST. */
  needed: number;
  andon: boolean;
}

export type SpareDraft = Pick<Spare, 'description' | 'part_no' | 'quantity' | 'unit_price' | 'gst_pct'>;

export interface Labour {
  id: string;
  job_card_id: string;
  problem_id: string;
  description: string;
  hours: number | null;
  amount: number;
  /** GST % (KAN-103). */
  gst_pct: number;
}

export interface DeliveryRevision {
  id: string;
  job_card_id: string;
  previous_delivery_at: string | null;
  revised_delivery_at: string;
  reason: string;
  revised_at: string;
}

export type TestResult = 'passed' | 'failed' | 'not_tested';

/** One approved problem in a quality check (KAN-101). */
export interface QualityCheckItem {
  id: string;
  check_id: string;
  problem_id: string;
  /** Checker confirms the problem is fixed. */
  fixed: boolean;
  test_result: TestResult;
  note: string | null;
  passed: boolean;
}

/** Final quality check of a job card (KAN-101), by a technician who did not do the work. */
export interface QualityCheck {
  id: string;
  job_card_id: string;
  checker_id: string;
  checked_at: string;
  passed: boolean;
  note: string | null;
  items: QualityCheckItem[];
}

/** Handover to the customer at delivery (KAN-101). */
export interface Handover {
  job_card_id: string;
  work_explained: boolean;
  old_parts_shown: boolean;
  advice_given: boolean;
  note: string | null;
  recorded_at: string;
}

export interface QualityCheckInput {
  problem_id: string;
  fixed: boolean;
  test_result: TestResult;
  note: string | null;
}

export interface JobCardBundle {
  card: JobCard;
  revisions: DeliveryRevision[];
  problems: Problem[];
  checks: JobCardCheck[];
  stageLogs: StageLog[];
  spares: Spare[];
  labour: Labour[];
  phaseLog: PhaseLogEntry[];
  deviations: Deviation[];
  andonCalls: AndonCall[];
  contacts: CustomerContact[];
  quoteLines: QuoteLine[];
  /** Waiting periods, oldest first (KAN-92). */
  waits: JobCardWait[];
  /** Issued versions, oldest first. */
  quotations: Quotation[];
  /** Earlier problems that this card's problems may repeat (KAN-102). */
  comebackSources: ComebackSource[];
  /** Quality checks, oldest first, with their items (KAN-101). */
  qualityChecks: QualityCheck[];
  handover: Handover | null;
  /** KAN-127: field visit carry list and customer signatures. */
  carryItems?: CarryItem[];
  signatures?: Signature[];
}

export interface JobCardFilters {
  status?: JobCardStatus | '';
  serviceTypeId?: string;
  search?: string;
  from?: string;
  to?: string;
}

/** What the screens need from the database (src/lib/supabase.js -> vehicleService). */
export interface VehicleServiceApi {
  listJobCards(filters: JobCardFilters): Promise<JobCard[]>;
  getJobCard(id: string): Promise<JobCardBundle>;
  createJobCard(input: JobCardInput): Promise<JobCard>;
  updateJobCard(id: string, input: Partial<JobCardInput>): Promise<void>;
  completeJobCard(id: string): Promise<void>;
  /** KAN-113: reason only when an administrator closes without a delivery. */
  closeJobCard(id: string, reasonWithoutDelivery?: string | null): Promise<void>;
  reopenJobCard(id: string): Promise<string>;
  reviseDelivery(id: string, revisedAt: string, reason: string): Promise<void>;
  /** null clears a delivery recorded by mistake. */
  recordDelivery(id: string, deliveredAt: string | null): Promise<void>;
  /** KAN-101: returns whether the check passed (a failed one reopens the failing problems). */
  recordQualityCheck(jobCardId: string, checkerId: string, items: QualityCheckInput[], note: string): Promise<boolean>;
  recordHandover(jobCardId: string, h: Pick<Handover, 'work_explained' | 'old_parts_shown' | 'advice_given' | 'note'>): Promise<void>;

  /** One phase forward (advisor) or back (admin); the database checks phaseBlocker's rules. */
  setPhase(id: string, phase: JobCardPhase): Promise<void>;

  addProblem(jobCardId: string, problem: Pick<Problem, 'description' | 'diagnosis' | 'technician_id' | 'sort_order'> & { problem_type_id?: string | null }): Promise<void>;
  updateProblem(id: string, changes: Partial<Pick<Problem, 'description' | 'diagnosis' | 'technician_id' | 'status' | 'problem_type_id' | 'estimated_hours' | 'needs_analysis' | 'analysis_hours' | 'spares_state' | 'spares_eta' | 'spares_note' | 'outsourced' | 'outsource_vendor_id' | 'outsource_sent_at' | 'outsource_due_at' | 'outsource_returned_at'>>): Promise<void>;

  answerCheck(id: string, changes: Partial<Pick<JobCardCheck, 'result' | 'notes' | 'photo_path'>>): Promise<void>;
  /** Saves the photo of a failed check (a JPEG); returns its path for photo_path. */
  uploadCheckPhoto(check: Pick<JobCardCheck, 'id' | 'job_card_id'>, photo: Blob): Promise<string>;
  getCheckPhoto(path: string): Promise<Blob>;
  /** Copies the service type's active general checklist to a job card that has no general checks yet; returns how many checks fit its visit and unit kind. */
  addGeneralChecklist(jobCardId: string, serviceTypeId: string, visitKind: VisitKind | null | undefined, unitKind: UnitKind | null | undefined): Promise<number>;
  /** KAN-126: change the visit kind in Inspection; the general checklist and the package follow. */
  setVisitKind(jobCardId: string, kind: VisitKind): Promise<void>;
  /** KAN-127: the field visit carry list (service advisor or the field technician). */
  addCarryItem(jobCardId: string, label: string, quantity: number): Promise<void>;
  setCarryItemPacked(itemId: string, packed: boolean): Promise<void>;
  removeCarryItem(itemId: string): Promise<void>;
  /** KAN-127: the vehicle goes to the shop on the same job card; the customer's signature if they are there. */
  pickUpVehicle(jobCardId: string, reason: string, signature: SignatureInput | null): Promise<void>;
  /** A Not OK general check becomes a new problem; returns its id. */
  raiseProblemFromCheck(checkId: string): Promise<string>;
  deleteProblem(id: string): Promise<void>;

  startStage(jobCardId: string, entry: Pick<StageLog, 'stage_id' | 'problem_id' | 'technician_id' | 'notes'>): Promise<void>;
  updateStageLog(id: string, changes: Partial<Pick<StageLog, 'stage_id' | 'problem_id' | 'technician_id' | 'started_at' | 'ended_at' | 'notes'>>): Promise<void>;
  deleteStageLog(id: string): Promise<void>;

  addSpare(problemId: string, spare: SpareDraft): Promise<void>;
  removeSpare(id: string): Promise<void>;
  /** KAN-123: spares price list per service type and component. */
  listComponentSpares(includeInactive?: boolean): Promise<ComponentSpare[]>;
  saveComponentSpare(item: Partial<ComponentSpare> & { description: string }): Promise<void>;
  /** KAN-123: the technician fits a spare from the price list on their own problem (My work). */
  addMySpare(problemId: string, priceItemId: string, quantity: number): Promise<AddMySpareResult>;
  removeMySpare(id: string): Promise<void>;
  /** KAN-123: spares on the technician's own job cards. */
  listMySpares(jobCardIds: string[]): Promise<Spare[]>;
  addLabour(jobCardId: string, problemId: string, labour: Pick<Labour, 'description' | 'hours' | 'amount' | 'gst_pct'>): Promise<void>;
  /** Analysis before quoting (KAN-103). */
  startAnalysis(problemId: string, technicianId: string): Promise<void>;
  finishAnalysis(problemId: string, findings: string): Promise<void>;
  deleteLabour(id: string): Promise<void>;

  /** The vehicle with this registration (registered) or chassis (unregistered) number, if any. */
  findVehicle(type: RegistrationType, number: string): Promise<Vehicle | null>;
  saveVehicle(vehicle: Partial<Vehicle> & VehicleDraft): Promise<Vehicle>;
  /** Units whose tag is this, or whose manufacturer serial contains it. */
  findUnits(term: string): Promise<Unit[]>;
  getUnitByTag(tag: string): Promise<Unit | null>;
  saveUnit(unit: Partial<Omit<Unit, 'tag_no'>> & UnitDraft): Promise<Unit>;
  markStickerPrinted(unitId: string): Promise<void>;
  /** Job cards of a vehicle or a unit, newest first. */
  jobCardsFor(filter: { vehicleId?: string; unitId?: string }): Promise<JobCard[]>;

  listServiceTypes(includeInactive?: boolean): Promise<ServiceType[]>;
  saveServiceType(type: Partial<ServiceType> & { name: string }): Promise<void>;
  /** Stages, technicians, problem types and checklist items of every service type (filter by service_type_id). */
  listStages(includeInactive?: boolean): Promise<ServiceStage[]>;
  saveStage(stage: Partial<ServiceStage> & { name: string }): Promise<void>;
  listTechnicians(includeInactive?: boolean): Promise<Technician[]>;
  /** service_type_ids, when given, replaces the technician's service types. */
  saveTechnician(tech: Partial<Technician> & { name: string }): Promise<void>;
  listProblemTypes(includeInactive?: boolean): Promise<ProblemType[]>;
  saveProblemType(type: Partial<ProblemType> & { name: string }): Promise<void>;
  listProblemTypeSpares(): Promise<ProblemTypeSpare[]>;
  saveProblemTypeSpare(spare: Partial<ProblemTypeSpare> & { problem_type_id: string; description: string }): Promise<void>;
  deleteProblemTypeSpare(id: string): Promise<void>;
  /** Quotation lines (KAN-91): prepared while the card is open and in inspection or quotation. */
  saveQuoteLines(lines: Array<Partial<QuoteLine> & Pick<QuoteLine, 'job_card_id' | 'problem_id' | 'kind' | 'description' | 'quantity' | 'unit_price' | 'gst_pct'>>): Promise<void>;
  deleteQuoteLine(id: string): Promise<void>;
  issueQuotation(jobCardId: string, expectedDeliveryAt: string, notes: string): Promise<void>;
  decideProblem(problemId: string, decision: ProblemApproval, via: ContactChannel | null, note: string): Promise<void>;
  confirmQuotation(jobCardId: string, firmDeliveryAt: string): Promise<void>;
  /** All checklist items: of every problem type and the general checklist. */
  listChecklistItems(includeInactive?: boolean): Promise<ChecklistItem[]>;
  saveChecklistItem(item: Partial<ChecklistItem> & { label: string }): Promise<void>;

  listPhaseLimits(): Promise<PhaseLimit[]>;
  /** null removes the limit. */
  savePhaseLimit(serviceTypeId: string, phase: JobCardPhase, limitHours: number | null): Promise<void>;
  /** Shop calendars with their hours and holidays (KAN-100). */
  listShopCalendars(): Promise<ShopCalendar[]>;
  /** Replaces a calendar's weekly hours (weekdays not listed are closed) and sets its time zone. */
  saveShopCalendar(calendarId: string, timeZone: string, hours: ShopHours[]): Promise<void>;
  /** A branch's own calendar, copied from the default. */
  createBranchCalendar(branchId: string): Promise<void>;
  /** Deletes a branch calendar (the branch then uses the default). */
  deleteShopCalendar(calendarId: string): Promise<void>;
  addShopHoliday(calendarId: string, holiday: string, name: string): Promise<void>;
  deleteShopHoliday(calendarId: string, holiday: string): Promise<void>;
  listBranches(): Promise<BranchSummary[]>;
  listDeviationReasons(includeInactive?: boolean): Promise<DeviationReason[]>;
  saveDeviationReason(reason: Partial<DeviationReason> & { name: string }): Promise<void>;
  /** Readiness and waiting (KAN-92). */
  listVendors(includeInactive?: boolean): Promise<Vendor[]>;
  saveVendor(vendor: Partial<Vendor> & { name: string }): Promise<void>;
  /** KAN-239: the make / model list (retired ones too when asked). */
  listVehicleModels(includeRetired?: boolean): Promise<VehicleModel[]>;
  saveVehicleModel(model: Partial<VehicleModel> & { name: string }): Promise<void>;
  /** KAN-239: the make / model text saved on vehicles (for "typed but not in the list"). */
  listTypedMakeModels(): Promise<(string | null)[]>;
  listWaitingReasons(includeInactive?: boolean): Promise<WaitingReason[]>;
  // KAN-111: technician time and cost.
  listNonProductiveReasons(includeInactive?: boolean): Promise<NonProductiveReason[]>;
  saveNonProductiveReason(reason: Partial<NonProductiveReason> & { name: string }): Promise<void>;
  /** Stage logs, non-productive activities, leave and shared labour in [from, to). */
  listTechnicianTime(from: string, to: string): Promise<TechnicianTimeData>;
  /** Empty without the cost permission (RLS). */
  listTechnicianCosts(): Promise<TechnicianCost[]>;
  saveTechnicianCost(cost: { technician_id: string; monthly_cost: number; effective_from: string; note: string | null }): Promise<void>;
  recordLeave(leave: { technician_id: string; day: string; portion: TechnicianLeave['portion']; note: string | null }): Promise<void>;
  removeLeave(id: string): Promise<void>;
  startMyActivity(reasonId: string, note: string | null): Promise<string>;
  stopActivity(id: string): Promise<void>;
  saveWaitingReason(reason: Partial<WaitingReason> & { name: string }): Promise<void>;
  /** Starts a waiting period with this reason (ending any current one); null = not waiting. */
  setWaitingReason(jobCardId: string, reasonId: string | null, note: string): Promise<void>;
  explainDeviation(id: string, reasonId: string, note: string): Promise<void>;
  listDeviations(filters: DeviationFilters): Promise<DeviationRow[]>;

  /** Open job cards and completed ones not delivered yet, for the andon board. */
  listBoard(): Promise<BoardItem[]>;
  /** My work (KAN-121): only the signed-in technician's job cards, without customer name or phone. */
  listMyBoard(): Promise<BoardItem[]>;
  raiseAndon(jobCardId: string, problemId: string | null, reasonId: string, note: string | null): Promise<void>;
  /** My work (KAN-106): the technician linked to the signed-in login, and their own work. */
  myTechnicianId(): Promise<string | null>;
  startMyStage(problemId: string, stageId: string): Promise<void>;
  finishMyStage(logId: string): Promise<void>;
  setMyProblemStatus(problemId: string, status: 'fixed' | 'not_fixed'): Promise<void>;
  /** KAN-110: the inspection. An advisor assigns it (null technician clears it); the technician runs it on My work. */
  assignInspection(jobCardId: string, technicianId: string | null, startIso: string | null, endIso: string | null): Promise<void>;
  startMyInspection(jobCardId: string): Promise<void>;
  answerMyCheck(checkId: string, result: CheckResult | null, notes: string | null, photoPath?: string | null): Promise<void>;
  /** KAN-125: finish a started check action: done, or not done with a reason (becomes Not OK). */
  finishMyAction(checkId: string, done: boolean, notes: string | null): Promise<void>;
  /** KAN-125: check actions the signed-in technician started and has not finished, on open job cards. */
  listMyPendingActions(technicianId: string): Promise<MyPendingAction[]>;
  finishMyInspection(jobCardId: string): Promise<void>;
  /** The inspection checks of one job card. */
  listChecks(jobCardId: string): Promise<JobCardCheck[]>;
  /** Logins that can be linked to a technician (admins only). */
  listLogins(): Promise<Login[]>;
  acknowledgeAndon(id: string): Promise<void>;
  resolveAndon(id: string, resolution: string): Promise<void>;
  listAndonCalls(filters: Pick<DeviationFilters, 'from' | 'to' | 'serviceTypeId'>): Promise<AndonCallRow[]>;

  // Problem solving (KAN-97)
  listKaizens(): Promise<Kaizen[]>;
  getKaizen(id: string): Promise<{ kaizen: Kaizen; links: KaizenLink[] }>;
  /** Creates or updates a record; returns its id. */
  saveKaizen(draft: KaizenDraft): Promise<string>;
  /** Closes (with a note) or reopens (closeNote undefined) a record. */
  setKaizenClosed(id: string, closed: boolean, closeNote?: string | null): Promise<void>;
  saveCountermeasure(draft: CountermeasureDraft): Promise<void>;
  deleteCountermeasure(id: string): Promise<void>;
  linkToKaizen(kaizenId: string, items: { deviationIds?: string[]; andonCallIds?: string[] }): Promise<void>;
  unlinkFromKaizen(linkId: string): Promise<void>;
  /** Deviations and andon calls of the job card with this number; null if there is none. */
  findJobCardIssues(jobCardNo: string): Promise<JobCardIssues | null>;

  /** Job cards delivered in the period (by delivery date) with their stage logs and phase history (KAN-98). At most 1000. */
  listDelivered(filters: Pick<DeviationFilters, 'from' | 'to' | 'serviceTypeId'>): Promise<Array<{ card: JobCard; stageLogs: StageLog[]; phaseLog: PhaseLogEntry[]; contacts: CustomerContact[] }>>;

  /** Logs a contact with the customer (KAN-99). */
  logCustomerContact(jobCardId: string, channel: ContactChannel, reached: boolean, note: string): Promise<void>;
  /** KAN-102 */
  decideComeback(problemId: string, confirm: boolean, note: string | null): Promise<string | null>;
  /** KAN-115: earlier problems a rework on this job card can be linked to. */
  listReworkCandidates(jobCardId: string): Promise<ReworkCandidate[]>;
  /** KAN-115: link a problem as a rework (confirmed comeback); returns the problem-solving record id. */
  linkRework(problemId: string, earlierProblemId: string, note: string): Promise<string | null>;
  logFollowUp(jobCardId: string, channel: ContactChannel, reached: boolean, outcome: FollowUpOutcome | null, note: string): Promise<void>;
  /** KAN-93: the end follows from the remaining estimate on the shop calendar. */
  scheduleProblem(problemId: string, technicianId: string, startIso: string, endIso: string): Promise<void>;
  unscheduleProblem(problemId: string): Promise<void>;
  /** A technician's open scheduled problems that end from now on (for the next free slot). */
  /** Includes the technician's planned inspections (id = the job card id, KAN-110). */
  listTechnicianPlans(technicianId: string): Promise<Array<Pick<Problem, 'id' | 'planned_start_at' | 'planned_end_at'>>>;
  /** Delivered job cards (last 120 days) with a follow-up set and not yet completed. */
  listFollowUps(): Promise<FollowUpItem[]>;

  /** KAN-109: finished work on job cards delivered since the date, for the skill matrix. */
  listSkillWork(since: string): Promise<SkillWorkData>;
  /** Every confirmed skill level (history kept forever); optionally one technician's. */
  listSkillLevels(technicianId?: string): Promise<SkillLevelRecord[]>;
  confirmSkillLevel(input: { technician_id: string; problem_type_id: string; level: SkillLevel; suggested_level: 1 | 2 | 3 | null; note: string }): Promise<void>;
  /** Improvement plans, open first; optionally one technician's. */
  listSkillPlans(technicianId?: string): Promise<SkillPlan[]>;
  saveSkillPlan(input: SkillPlanInput): Promise<void>;
  closeSkillPlan(id: string, note: string): Promise<void>;
}

/** A login (auth user), for linking a technician (KAN-106). */
export interface Login {
  id: string;
  email: string;
  full_name: string | null;
}

export interface VehicleServiceAccess {
  canView: boolean;
  canManageJobCards: boolean;
  canRecordCharges: boolean;
  canManageSetup: boolean;
  /** Start and finish own stages, mark own problems fixed (Service Technician, KAN-106). */
  canRecordOwnWork: boolean;
  /** See and enter technician cost; see earnings (Admin, Accounts; KAN-111). Optional: older callers. */
  canSeeCost?: boolean;
  /** Service admin: Administrator or a role with admin_service (KAN-167): reopen, move back a phase, close without delivery. */
  isAdmin: boolean;
}
