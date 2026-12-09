/** Rows of the vehicle service tables (database/schema/tables). */

export type JobCardStatus = 'open' | 'completed' | 'closed';
export type ProblemStatus = 'open' | 'fixed' | 'not_fixed';
/** Where an open job card is in the service process (set only through setPhase). */
export type JobCardPhase = 'inspection' | 'quotation' | 'planning' | 'scheduled' | 'in_service';
export type ProblemSource = 'customer' | 'inspection';
export type CheckResult = 'ok' | 'not_ok' | 'na';

/** Problem catalog entry: its checklist is in ChecklistItem (problem_type_id = id). */
export interface ProblemType {
  id: string;
  name: string;
  description: string | null;
  standard_hours: number | null;
  active: boolean;
}

/** Checklist item of a problem type; problem_type_id null = the general checklist. */
export interface ChecklistItem {
  id: string;
  problem_type_id: string | null;
  label: string;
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
}

export interface ServiceStage {
  id: string;
  name: string;
  sort_order: number;
  active: boolean;
}

export interface Technician {
  id: string;
  name: string;
  phone: string | null;
  branch_id: string | null;
  active: boolean;
}

export interface JobCard {
  id: string;
  job_card_no: string;
  branch_id: string | null;
  customer_contact_id: string | null;
  customer_name: string;
  customer_phone: string | null;
  vehicle_reg_no: string;
  vehicle_make_model: string | null;
  odometer_km: number | null;
  received_at: string;
  /** Delivery promised when the vehicle came in. */
  expected_delivery_at: string | null;
  /** Latest revised promise; set only through reviseDelivery. */
  revised_delivery_at: string | null;
  /** When the vehicle was handed over; set only through recordDelivery. */
  delivered_at: string | null;
  status: JobCardStatus;
  phase: JobCardPhase;
  notes: string | null;
  completed_at: string | null;
  closed_at: string | null;
  created_at: string;
}

/** Fields the service advisor fills in on a job card. */
export type JobCardInput = Pick<
  JobCard,
  'customer_name' | 'customer_phone' | 'vehicle_reg_no' | 'vehicle_make_model' | 'odometer_km' | 'received_at' | 'expected_delivery_at' | 'notes'
> & { branch_id?: string | null };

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
  item_id: string;
  location_id: string;
  quantity: number;
  unit_price: number;
  /** Joined from inventory_items for display. */
  item_name?: string;
  item_code?: string;
}

export interface Labour {
  id: string;
  job_card_id: string;
  problem_id: string;
  description: string;
  hours: number | null;
  amount: number;
}

export interface DeliveryRevision {
  id: string;
  job_card_id: string;
  previous_delivery_at: string | null;
  revised_delivery_at: string;
  reason: string;
  revised_at: string;
}

export interface JobCardBundle {
  card: JobCard;
  revisions: DeliveryRevision[];
  problems: Problem[];
  checks: JobCardCheck[];
  stageLogs: StageLog[];
  spares: Spare[];
  labour: Labour[];
}

/** One inventory item with its stock at one location of a branch. */
export interface StockOption {
  item_id: string;
  item_code: string;
  item_name: string;
  unit: string;
  selling_price: number | null;
  location_id: string;
  location_name: string;
  quantity: number;
}

export interface JobCardFilters {
  status?: JobCardStatus | '';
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
  closeJobCard(id: string): Promise<void>;
  reopenJobCard(id: string): Promise<string>;
  reviseDelivery(id: string, revisedAt: string, reason: string): Promise<void>;
  /** null clears a delivery recorded by mistake. */
  recordDelivery(id: string, deliveredAt: string | null): Promise<void>;

  /** One phase forward (advisor) or back (admin); the database checks phaseBlocker's rules. */
  setPhase(id: string, phase: JobCardPhase): Promise<void>;

  addProblem(jobCardId: string, problem: Pick<Problem, 'description' | 'diagnosis' | 'technician_id' | 'sort_order'> & { problem_type_id?: string | null }): Promise<void>;
  updateProblem(id: string, changes: Partial<Pick<Problem, 'description' | 'diagnosis' | 'technician_id' | 'status' | 'problem_type_id'>>): Promise<void>;

  answerCheck(id: string, changes: Partial<Pick<JobCardCheck, 'result' | 'notes'>>): Promise<void>;
  /** Copies the active general checklist to a job card that has no general checks yet. */
  addGeneralChecklist(jobCardId: string): Promise<void>;
  /** A Not OK general check becomes a new problem; returns its id. */
  raiseProblemFromCheck(checkId: string): Promise<string>;
  deleteProblem(id: string): Promise<void>;

  startStage(jobCardId: string, entry: Pick<StageLog, 'stage_id' | 'problem_id' | 'technician_id' | 'notes'>): Promise<void>;
  updateStageLog(id: string, changes: Partial<Pick<StageLog, 'stage_id' | 'problem_id' | 'technician_id' | 'started_at' | 'ended_at' | 'notes'>>): Promise<void>;
  deleteStageLog(id: string): Promise<void>;

  stockOptions(branchId: string | null): Promise<StockOption[]>;
  addSpare(problemId: string, itemId: string, locationId: string, quantity: number, unitPrice: number | null): Promise<void>;
  removeSpare(id: string): Promise<void>;
  addLabour(jobCardId: string, problemId: string, labour: Pick<Labour, 'description' | 'hours' | 'amount'>): Promise<void>;
  deleteLabour(id: string): Promise<void>;

  listStages(includeInactive?: boolean): Promise<ServiceStage[]>;
  saveStage(stage: Partial<ServiceStage> & { name: string }): Promise<void>;
  listTechnicians(includeInactive?: boolean): Promise<Technician[]>;
  saveTechnician(tech: Partial<Technician> & { name: string }): Promise<void>;
  listProblemTypes(includeInactive?: boolean): Promise<ProblemType[]>;
  saveProblemType(type: Partial<ProblemType> & { name: string }): Promise<void>;
  /** All checklist items: of every problem type and the general checklist. */
  listChecklistItems(includeInactive?: boolean): Promise<ChecklistItem[]>;
  saveChecklistItem(item: Partial<ChecklistItem> & { label: string }): Promise<void>;
}

export interface VehicleServiceAccess {
  canView: boolean;
  canManageJobCards: boolean;
  canRecordCharges: boolean;
  canManageSetup: boolean;
  isAdmin: boolean;
}
