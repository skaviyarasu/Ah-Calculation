/**
 * Sample data for the UI audit (KAN-107): a busy service shop, so lists and tables are full and
 * long text is present. In-memory only; writes are accepted and ignored.
 */
import type {
  JobCardCheck, MyInspection, SkillLevelRecord, SkillPlan, SkillWorkData, NonProductiveReason, TechnicianCost, TechnicianTimeData,
  BoardItem, ChecklistItem, Deviation, DeviationReason, DeviationRow, FollowUpItem, JobCard, JobCardBundle, Kaizen,
  PhaseLimit, Problem, ProblemType, ProblemTypeSpare, ServiceStage, ServiceType, ShopCalendar, StageLog, Technician,
  Vendor, VehicleServiceApi, WaitingReason, AndonCall, AndonCallRow, QuoteLine, Quotation,
} from '../../src/lib/vehicleService/index.ts';

const at = (dayOffset: number, h: number, m = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};

const serviceTypes: ServiceType[] = [
  { id: 'vs', name: 'Vehicle service', code: 'VS', phases: ['inspection', 'quotation', 'planning', 'scheduled', 'in_service'], needs_vehicle: true, needs_serial: false, deviation_tolerance_pct: 10, labour_rate: 650, labour_gst_pct: 18, at_risk_buffer_hours: 4, comeback_days: 30, follow_up_days: 3, skill_min_jobs: 3, skill_on_standard_pct: 70, skill_first_time_pct: 90, skill_period_days: 90, spares_at_repair: false, uses_visit_kinds: true, sort_order: 10, active: true },
  { id: 'es', name: 'Electronics service', code: 'ES', phases: ['inspection', 'quotation', 'planning', 'scheduled', 'in_service'], needs_vehicle: false, needs_serial: true, deviation_tolerance_pct: 10, labour_rate: 500, labour_gst_pct: 18, at_risk_buffer_hours: 4, comeback_days: 30, follow_up_days: 3, skill_min_jobs: 3, skill_on_standard_pct: 70, skill_first_time_pct: 90, skill_period_days: 90, spares_at_repair: true, sort_order: 20, active: true },
  { id: 'bs', name: 'Battery service', code: 'BS', phases: ['inspection', 'quotation', 'planning', 'scheduled', 'in_service'], needs_vehicle: false, needs_serial: true, deviation_tolerance_pct: 15, labour_rate: 550, labour_gst_pct: 18, at_risk_buffer_hours: 6, comeback_days: 60, follow_up_days: 7, skill_min_jobs: 3, skill_on_standard_pct: 70, skill_first_time_pct: 90, skill_period_days: 90, spares_at_repair: false, sort_order: 30, active: true },
];

const stageNames: Array<[string, number, boolean, number | null]> = [
  ['Received', 10, false, 15], ['Inspection', 15, true, 30], ['Diagnosis', 20, true, 45], ['Estimate approval', 30, false, null], ['Repair', 40, true, 120], ['Testing/QC', 50, true, 30], ['Ready for delivery', 60, false, 10], ['Delivered', 70, false, 10],
];
const stages: ServiceStage[] = serviceTypes.flatMap((t) =>
  stageNames.map(([name, sort, tech, std]) => ({ id: `${t.id}-${sort}`, service_type_id: t.id, name, sort_order: sort, active: true, standard_minutes: std, technician_stage: tech, inspection_stage: name === 'Inspection' })),
);

const technicians: Technician[] = [
  { id: 't1', name: 'Ravi Kumar', phone: '98400 11111', branch_id: 'b1', active: true, service_type_ids: ['vs', 'es'], user_id: 'u1' },
  { id: 't2', name: 'Mani Shankar', phone: '98400 22222', branch_id: 'b1', active: true, service_type_ids: ['vs'], user_id: null },
  { id: 't3', name: 'Lakshmi Narayanan', phone: null, branch_id: 'b1', active: true, service_type_ids: ['bs', 'es'], user_id: 'u3' },
  { id: 't4', name: 'Arun Prakash', phone: '98400 44444', branch_id: 'b2', active: false, service_type_ids: ['vs'], user_id: null },
];

const problemTypes: ProblemType[] = [
  { id: 'pt1', service_type_id: 'vs', name: 'Brake pads', description: 'Front or rear pads worn below 2 mm', standard_hours: 1.5, needs_analysis: false, analysis_hours: null, is_outsourced: false, outsource_days: null, no_spares_needed: false, unit_kind: null, labour_charge: null, active: true },
  { id: 'pt2', service_type_id: 'vs', name: 'Charger port', description: null, standard_hours: 2, needs_analysis: true, analysis_hours: 0.5, is_outsourced: false, outsource_days: null, no_spares_needed: false, unit_kind: null, labour_charge: null, active: true },
  { id: 'pt3', service_type_id: 'vs', name: 'Motor rewinding', description: 'Sent to the motor vendor', standard_hours: 1, needs_analysis: false, analysis_hours: null, is_outsourced: true, outsource_days: 5, no_spares_needed: false, unit_kind: null, labour_charge: null, active: true },
  { id: 'pt4', service_type_id: 'vs', name: 'Software update', description: null, standard_hours: 0.5, needs_analysis: false, analysis_hours: null, is_outsourced: false, outsource_days: null, no_spares_needed: true, unit_kind: null, labour_charge: null, active: true },
  { id: 'pt7', service_type_id: 'vs', name: 'General service package', description: 'Water wash, general check-up, brake cleaning', standard_hours: 2, needs_analysis: false, analysis_hours: null, is_outsourced: false, outsource_days: null, no_spares_needed: true, unit_kind: null, labour_charge: 999, is_package: true, active: true },
  { id: 'pt8', service_type_id: 'vs', name: 'Field visit charge', description: 'Travel to the customer\'s place for a field service', standard_hours: null, needs_analysis: false, analysis_hours: null, is_outsourced: false, outsource_days: null, no_spares_needed: true, unit_kind: null, labour_charge: null, is_field_fee: true, active: true },
  { id: 'pt6', service_type_id: 'es', name: 'Charger - no output', description: null, standard_hours: 1, needs_analysis: false, analysis_hours: null, is_outsourced: false, outsource_days: null, no_spares_needed: false, unit_kind: 'charger', labour_charge: 450, active: true },
  { id: 'pt7', service_type_id: 'es', name: 'Controller - no start', description: null, standard_hours: 1.5, needs_analysis: true, analysis_hours: 0.5, is_outsourced: false, outsource_days: null, no_spares_needed: false, unit_kind: 'controller', labour_charge: null, active: true },
  { id: 'pt5', service_type_id: 'bs', name: 'Cell imbalance', description: 'Pack voltage spread above 50 mV', standard_hours: 4, needs_analysis: true, analysis_hours: 1, is_outsourced: false, outsource_days: null, no_spares_needed: false, unit_kind: null, labour_charge: null, active: true },
];

const problemTypeSpares: ProblemTypeSpare[] = [
  { id: 'ps1', problem_type_id: 'pt1', description: 'Brake pad set (rear, sintered)', part_no: 'BP-450-R', quantity: 1, unit_price: 850, gst_pct: 28, sort_order: 10 },
  { id: 'ps2', problem_type_id: 'pt2', description: 'Charger port assembly with 300 mm harness', part_no: 'CP-TYPE6-300', quantity: 1, unit_price: 2400, gst_pct: 18, sort_order: 10 },
];

const checklist: ChecklistItem[] = [
  ...['Tyre pressure', 'Lights and indicators', 'Horn', 'Brake play', 'Battery state of charge', 'Body damage noted with photos'].map((label, i) => ({ id: `cg${i}`, problem_type_id: null, service_type_id: 'vs', visit_kinds: i < 3 ? (['general', 'problem'] as ('general' | 'problem')[]) : null, unit_kind: null, label, sort_order: i * 10, active: true })),
  { id: 'cq1', problem_type_id: null, service_type_id: 'es', unit_kind: 'controller', label: 'Is the outer case free of cracks, dents and burn marks?', answer_format: 'yes_no', problem_answer: 'no', photo_when_not_ok: true, sort_order: 10, active: true },
  { id: 'cq2', problem_type_id: null, service_type_id: 'es', unit_kind: 'controller', label: 'Is there any water or moisture inside?', answer_format: 'yes_no', problem_answer: 'yes', photo_when_not_ok: true, sort_order: 20, active: true },
  { id: 'cq3', problem_type_id: null, service_type_id: 'es', unit_kind: 'controller', label: 'Does the throttle signal work?', answer_format: 'yes_no', problem_answer: 'no', sort_order: 30, active: true },
  { id: 'cp1', problem_type_id: 'pt1', service_type_id: null, unit_kind: null, label: 'Measure pad thickness (mm)', sort_order: 10, active: true },
  { id: 'cp2', problem_type_id: 'pt1', service_type_id: null, unit_kind: null, label: 'Check disc for scoring', sort_order: 20, active: true },
];

const reasons: DeviationReason[] = ['Spares late', 'Extra fault found', 'Waiting for customer approval', 'Technician absent', 'Tool or equipment not available', 'Rework after quality check'].map((name, i) => ({ id: `r${i}`, name, sort_order: i * 10, active: true }));
const vendors: Vendor[] = [
  { id: 'v1', name: 'Sri Murugan Motor Works', contact_name: 'Selvam', phone: '044 2345 6789', usual_days: 5, active: true },
  { id: 'v2', name: 'Chennai Controller Repairs', contact_name: null, phone: null, usual_days: 3, active: true },
];
const waitingReasons: WaitingReason[] = ['Waiting for spares', 'Waiting for customer approval', 'Waiting for vendor', 'No technician free'].map((name, i) => ({ id: `w${i}`, name, sort_order: i * 10, active: true }));
const phaseLimits: PhaseLimit[] = [
  { service_type_id: 'vs', phase: 'inspection', limit_hours: 2 }, { service_type_id: 'vs', phase: 'quotation', limit_hours: 24 }, { service_type_id: 'vs', phase: 'planning', limit_hours: 8 },
];
const calendars: ShopCalendar[] = [
  {
    id: 'c1', branch_id: null, time_zone: 'Asia/Kolkata',
    hours: [1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opens: '09:00', closes: '19:00', break_start: '13:00', break_end: '14:00' })),
    holidays: [{ holiday: '2027-01-15', name: 'Pongal' }, { holiday: '2027-01-26', name: 'Republic Day' }],
  },
];

const customers = ['Senthil Kumar', 'Priya Ramachandran', 'Mohammed Irfan', 'Divya Subramaniam', 'Karthikeyan Balasubramanian', 'Anitha', 'Venkatesh Iyer', 'Fathima Beevi'];
const models = ['Ather 450X Gen 3', 'Ola S1 Pro', 'TVS iQube ST', 'Ather Rizta Z', 'Bajaj Chetak Premium', 'Hero Vida V1 Pro'];
const phases: JobCard['phase'][] = ['inspection', 'quotation', 'planning', 'scheduled', 'in_service', 'in_service', 'scheduled', 'quotation'];

const cards: JobCard[] = customers.map((customer_name, i) => ({
  id: `jc${i + 1}`,
  job_card_no: `VS-2026-${String(41 + i).padStart(4, '0')}`,
  // KAN-126: the first card was created before visit kinds (not set); the rest have one.
  visit_kind: i === 0 ? null : (['general', 'problem', 'field'] as const)[i % 3],
  // KAN-127: field cards have a site; the second one was picked up to the shop.
  site_address: i % 3 === 2 ? `No. ${12 + i}, 3rd Cross Street, Velachery, Chennai 600042` : null,
  site_contact: i % 3 === 2 ? `Selvi (daughter) 98400 7${i}${i}${i}${i}` : null,
  picked_up_at: i === 5 ? at(0, 11) : null,
  pick_up_reason: i === 5 ? 'Motor controller needs the bench tester' : null,
  service_type_id: 'vs',
  branch_id: 'b1',
  customer_contact_id: null,
  customer_name,
  customer_phone: `98${i}40 5${i}${i}${i}${i}`,
  vehicle_id: `veh${i}`,
  unit_id: null,
  vehicle: { id: `veh${i}`, registration_type: 'registered', reg_no: `TN 0${(i % 9) + 1} AB ${1200 + i * 111}`, chassis_no: `MD9AE${i}KX1234567${i}`, make_model: models[i % models.length], notes: null },
  unit: null,
  odometer_km: 4200 + i * 1375,
  received_at: at(-(i % 3), 9 + i),
  expected_delivery_at: at(1 + (i % 2), 18),
  firm_delivery_at: i % 3 === 0 ? at(2, 18) : null,
  firm_set_at: null,
  revised_delivery_at: i === 4 ? at(3, 12) : null,
  delivered_at: null,
  status: 'open',
  phase: phases[i],
  // KAN-110: the card in Inspection is Ravi's (the My work technician), planned this morning.
  inspection_technician_id: phases[i] === 'inspection' ? 't1' : null,
  inspection_planned_start_at: phases[i] === 'inspection' ? at(0, 9) : null,
  inspection_planned_end_at: phases[i] === 'inspection' ? at(0, 9, 30) : null,
  inspection_done_at: null,
  notes: i === 0 ? 'Customer says the rear brake squeals at low speed and the charging sometimes stops at 80%. Wants it back before the weekend trip.' : null,
  completed_at: null,
  closed_at: null,
  created_at: at(-(i % 3), 9 + i),
}));
// KAN-123: Ravi's scheduled card is an electronics charger job; he picks spares on My work, up to the customer's limit.
cards[3] = {
  ...cards[3],
  service_type_id: 'es',
  job_card_no: 'ES-2026-0012',
  vehicle_id: null,
  vehicle: null,
  unit_id: 'unit1',
  unit: { id: 'unit1', tag_no: 'U-000123', kind: 'charger', manufacturer_serial: 'CHG48V-22-0917', description: '48 V 15 A charger', vehicle_id: null, notes: null, label_printed_at: at(-1, 10) },
  spares_limit: 1500,
};
const componentSpares = [
  { id: 'cs1', service_type_id: 'es', unit_kind: 'charger' as const, description: 'MOSFET IRF3205', part_no: 'IRF3205', unit_price: 95, gst_pct: 18, active: true },
  { id: 'cs2', service_type_id: 'es', unit_kind: 'charger' as const, description: 'Bridge rectifier 25 A', part_no: 'KBPC2510', unit_price: 140, gst_pct: 18, active: true },
  { id: 'cs3', service_type_id: 'es', unit_kind: 'charger' as const, description: 'Electrolytic capacitor 470 µF 450 V', part_no: 'C470-450', unit_price: 210, gst_pct: 18, active: true },
  { id: 'cs4', service_type_id: 'es', unit_kind: 'controller' as const, description: 'Hall sensor board', part_no: 'HSB-3', unit_price: 320, gst_pct: 18, active: true },
  { id: 'cs5', service_type_id: 'es', unit_kind: null, description: 'Fuse 10 A (blade)', part_no: null, unit_price: 20, gst_pct: 18, active: true },
];
const mySpares = [
  { id: 'msp1', job_card_id: 'jc4', problem_id: 'p3a', description: 'MOSFET IRF3205', part_no: 'IRF3205', quantity: 2, unit_price: 95, gst_pct: 18, item_id: null, location_id: null, inventory_transaction_id: null, price_list_id: 'cs1' },
];

const problem = (id: string, job_card_id: string, description: string, over: Partial<Problem> = {}): Problem => ({
  id, job_card_id, description, diagnosis: null, technician_id: 't1', status: 'open', sort_order: 10, problem_type_id: 'pt1', source: 'customer', estimated_hours: 1.5,
  approval: 'approved', approval_via: 'phone', approval_note: null, approval_at: at(-1, 12), approval_quotation_id: 'q1',
  needs_analysis: false, analysis_hours: null, analysis_technician_id: null, analysis_started_at: null, analysis_done_at: null, findings: null,
  spares_state: 'in_hand', spares_eta: null, spares_note: null, outsourced: false, outsource_vendor_id: null, outsource_sent_at: null, outsource_due_at: null, outsource_returned_at: null,
  comeback_of_problem_id: null, comeback_state: null, comeback_note: null, planned_start_at: at(0, 10), planned_end_at: at(0, 11, 30),
  ...over,
});

const problemsByCard: Record<string, Problem[]> = Object.fromEntries(
  cards.map((c, i) => [
    c.id,
    [
      problem(`p${i}a`, c.id, i === 0 ? 'Rear brake squeals at low speed and the pads look worn' : 'Brake pads worn', { technician_id: technicians[i % 3].id }),
      problem(`p${i}b`, c.id, 'Charging stops at 80% on the home charger', { problem_type_id: 'pt2', needs_analysis: true, analysis_hours: 0.5, findings: i === 0 ? 'Port pins corroded; harness fine.' : null, spares_state: i % 2 ? 'ordered' : 'to_order', spares_eta: at(2, 12), approval: i % 3 === 1 ? 'pending' : 'approved', technician_id: technicians[(i + 1) % 3].id, planned_start_at: at(0, 14), planned_end_at: at(0, 16) }),
      problem(`p${i}c`, c.id, 'Front left indicator not working', { source: 'inspection', problem_type_id: null, approval: i % 2 ? 'declined' : 'approved', estimated_hours: 0.5, technician_id: null, planned_start_at: null, planned_end_at: null }),
    ],
  ]),
);

const stageLogsByCard: Record<string, StageLog[]> = Object.fromEntries(
  cards.map((c, i) => [
    c.id,
    c.phase === 'in_service'
      ? [
          { id: `l${i}1`, job_card_id: c.id, stage_id: 'vs-10', problem_id: null, technician_id: 't2', started_at: at(0, 9), ended_at: at(0, 9, 20), notes: null },
          { id: `l${i}2`, job_card_id: c.id, stage_id: 'vs-20', problem_id: `p${i}a`, technician_id: 't1', started_at: at(0, 9, 30), ended_at: at(0, 10, 40), notes: 'Pads at 1.5 mm' },
          { id: `l${i}3`, job_card_id: c.id, stage_id: 'vs-40', problem_id: `p${i}a`, technician_id: 't1', started_at: at(0, 10, 45), ended_at: null, notes: null },
        ]
      : c.phase === 'inspection'
        ? [{ id: `l${i}1`, job_card_id: c.id, stage_id: 'vs-15', problem_id: null, technician_id: 't1', started_at: at(0, 9, 5), ended_at: null, notes: null }]
        : [{ id: `l${i}1`, job_card_id: c.id, stage_id: 'vs-10', problem_id: null, technician_id: 't2', started_at: at(-1, 9), ended_at: at(-1, 9, 25), notes: null }],
  ]),
);

const deviation = (id: string, job_card_id: string, kind: Deviation['kind'], over: Partial<Deviation> = {}): Deviation => ({
  id, job_card_id, kind, stage_id: kind === 'stage' ? 'vs-20' : null, problem_id: null, phase: kind === 'phase' ? 'quotation' : null,
  planned_minutes: 45, actual_minutes: 70, over_minutes: 25, planned_amount: null, actual_amount: null, detected_at: at(0, 10, 40), reason_id: null, note: null, explained_at: null, ...over,
});

const andonCalls: AndonCall[] = [
  { id: 'a1', job_card_id: 'jc5', problem_id: 'p4a', reason_id: 'r4', note: 'Need the brake bleeding kit from branch 2', raised_at: at(0, 11), acknowledged_at: null, resolved_at: null, resolution: null },
  { id: 'a2', job_card_id: 'jc6', problem_id: null, reason_id: 'r1', note: null, raised_at: at(0, 10), acknowledged_at: at(0, 10, 5), resolved_at: null, resolution: null },
];

const contacts = (job_card_id: string) => [
  { id: `ct-${job_card_id}`, job_card_id, contacted_at: at(0, 9, 30), channel: 'whatsapp' as const, reached: true, note: 'Told the customer the charger port part arrives tomorrow; delivery moves to Saturday noon.', purpose: 'update' as const, outcome: null },
];

const board: BoardItem[] = cards.map((card, i) => ({
  card,
  stageLogs: stageLogsByCard[card.id],
  problems: problemsByCard[card.id],
  phaseEntry: { id: `pe${i}`, job_card_id: card.id, phase: card.phase, entered_at: at(0, 8 + (i % 4)), left_at: null },
  unexplainedDeviations: i % 3 === 0 ? 2 : 0,
  openCalls: andonCalls.filter((a) => a.job_card_id === card.id),
  lastRevisionAt: i === 4 ? at(0, 9) : null,
  lastAndonAt: andonCalls.find((a) => a.job_card_id === card.id)?.raised_at ?? null,
  contacts: i === 4 ? contacts(card.id) : [],
  wait: i === 7 ? { id: 'wt1', job_card_id: card.id, reason_id: 'w1', note: 'Customer travelling, will call back', started_at: at(0, 10), ended_at: null } : null,
  carryItems: card.visit_kind === 'field' ? carryItems(card.id) : [],
}));

const deviationRows: DeviationRow[] = cards.slice(0, 6).flatMap((c, i) => [
  { ...deviation(`d${i}1`, c.id, 'stage', { problem_id: `p${i}a`, reason_id: i % 2 ? 'r1' : null, note: i % 2 ? 'Pads came from the other branch' : null }), job_card_no: c.job_card_no, customer_name: c.customer_name, service_type_id: 'vs', stage_name: 'Diagnosis', problem_description: problemsByCard[c.id][0].description, kaizen_ids: i === 1 ? ['k1'] : [] },
  { ...deviation(`d${i}2`, c.id, i % 2 ? 'phase' : 'quote', i % 2 ? {} : { planned_minutes: 0, actual_minutes: 0, over_minutes: 0, planned_amount: 4200, actual_amount: 5150.5 }), job_card_no: c.job_card_no, customer_name: c.customer_name, service_type_id: 'vs', stage_name: null, problem_description: null, kaizen_ids: [] },
]);

const kaizens: Kaizen[] = [
  {
    id: 'k1', kaizen_no: 1, title: 'Brake pads late from the other branch', problem_statement: 'Three job cards in a week waited more than a day for brake pads that were in stock at branch 2.', service_type_id: 'vs',
    whys: ['Pads were not in stock at branch 1', 'Reorder level not set for the 450X rear pad', 'New model added without stock levels', 'No step in the new-model checklist for spares', ''], root_cause: 'The new-model checklist has no step to set spares stock levels.',
    created_at: at(-5, 10), updated_at: at(-1, 16), closed_at: null, close_note: null, linkCount: 3,
    countermeasures: [
      { id: 'cm1', kaizen_id: 'k1', action: 'Add "set reorder levels for common spares" to the new-model checklist', owner: 'Stores lead', due_date: '2026-12-20', done_at: null, done_note: null, check_on: '2027-01-20', checked_at: null, effective: null, check_note: null },
      { id: 'cm2', kaizen_id: 'k1', action: 'Set reorder level 6 for BP-450-R', owner: 'Stores lead', due_date: '2026-12-12', done_at: at(-1, 15), done_note: 'Done in Zoho', check_on: '2027-01-12', checked_at: null, effective: null, check_note: null },
    ],
  },
  { id: 'k2', kaizen_no: 2, title: 'Andon: brake bleeding kit missing', problem_statement: null, service_type_id: 'vs', whys: ['', '', '', '', ''], root_cause: null, created_at: at(0, 11), updated_at: at(0, 11), closed_at: null, close_note: null, linkCount: 1, countermeasures: [] },
];

const quoteLines: QuoteLine[] = [
  { id: 'ql1', job_card_id: 'jc1', problem_id: 'p0a', kind: 'spare', description: 'Brake pad set (rear, sintered)', part_no: 'BP-450-R', quantity: 1, unit_price: 850, gst_pct: 28, amount: 850, sort_order: 10 },
  { id: 'ql2', job_card_id: 'jc1', problem_id: 'p0a', kind: 'labour', description: 'Labour', part_no: null, quantity: 1.5, unit_price: 650, gst_pct: 18, amount: 975, sort_order: 20 },
  { id: 'ql3', job_card_id: 'jc1', problem_id: 'p0b', kind: 'spare', description: 'Charger port assembly with 300 mm harness', part_no: 'CP-TYPE6-300', quantity: 1, unit_price: 2400, gst_pct: 18, amount: 2400, sort_order: 30 },
];
const quotation: Quotation = {
  id: 'q1', job_card_id: 'jc1', version: 1, quote_no: 'QT-VS-2026-0041', expected_delivery_at: at(2, 18), notes: null,
  problems: problemsByCard.jc1.map((p) => ({ id: p.id, description: p.description })),
  lines: quoteLines.map((l) => ({ problem_id: l.problem_id, kind: l.kind, description: l.description, part_no: l.part_no, quantity: l.quantity, unit_price: l.unit_price, gst_pct: l.gst_pct, amount: l.amount, gst_amount: Math.round(l.amount * l.gst_pct) / 100 })),
  subtotal: 4225, gst_total: 845.5, total: 5070.5, issued_at: at(-1, 11),
};

function carryItems(jobCardId: string) {
  return ['Multimeter', 'Brake pad set (rear, sintered)', 'Torque wrench 10-60 Nm with 13 mm socket', 'Portable charger 60 V'].map((label, k) => ({
    id: `ci${jobCardId}${k}`,
    job_card_id: jobCardId,
    label,
    quantity: k === 1 ? 2 : 1,
    packed_at: k < 2 ? at(0, 8, 30) : null,
    packed_by: k < 2 ? 'u1' : null,
    created_at: at(0, 8, k),
  }));
}
const SIGNATURE_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

function bundle(ref: string): JobCardBundle {
  // KAN-240: 'jc1@planning' = job card jc1 in that phase (default In service).
  const [id, phase = 'in_service'] = ref.split('@');
  const card = cards.find((c) => c.id === id) ?? cards[0];
  const i = cards.indexOf(card);
  const problems = problemsByCard[card.id];
  return {
    card: { ...card, phase: phase as JobCardBundle['card']['phase'] },
    revisions: [{ id: 'rv1', job_card_id: card.id, previous_delivery_at: at(1, 18), revised_delivery_at: at(2, 12), reason: 'Charger port part arrives tomorrow from Bengaluru', revised_at: at(0, 9) }],
    problems,
    checks: checklist.slice(0, 6).map((c, k) => ({ id: `ck${k}`, job_card_id: card.id, problem_id: null, checklist_item_id: c.id, label: c.label, sort_order: c.sort_order, result: k === 1 ? 'not_ok' : k < 5 ? 'ok' : null, notes: k === 1 ? 'Front left indicator dead' : null, raised_problem_id: k === 1 ? problems[2].id : null, checked_at: k < 5 ? at(-1, 10) : null })),
    stageLogs: [
      ...stageLogsByCard.jc5,
      { id: 'lx', job_card_id: card.id, stage_id: 'vs-20', problem_id: problems[1].id, technician_id: 't2', started_at: at(-1, 14), ended_at: at(-1, 15, 10), notes: 'Port pins corroded' },
    ].map((l) => ({ ...l, job_card_id: card.id, problem_id: l.problem_id ? l.problem_id.replace(/^p\d/, `p${i}`) : null })),
    spares: [
      { id: 'sp1', job_card_id: card.id, problem_id: problems[0].id, description: 'Brake pad set (rear, sintered)', part_no: 'BP-450-R', quantity: 1, unit_price: 850, gst_pct: 28, item_id: null, location_id: null, inventory_transaction_id: null },
      { id: 'sp2', job_card_id: card.id, problem_id: problems[1].id, description: 'Charger port assembly with 300 mm harness and weatherproof boot', part_no: 'CP-TYPE6-300-WB', quantity: 1, unit_price: 2650, gst_pct: 18, item_id: null, location_id: null, inventory_transaction_id: null },
    ],
    labour: [{ id: 'lb1', job_card_id: card.id, problem_id: problems[0].id, description: 'Replace rear pads and bed in', hours: 1.5, amount: 975, gst_pct: 18 }],
    phaseLog: (['inspection', 'quotation', 'planning', 'scheduled', 'in_service'] as const).map((phase, k) => ({ id: `ph${k}`, job_card_id: card.id, phase, entered_at: at(-1, 9 + k * 2), left_at: k < 4 ? at(-1, 11 + k * 2) : null })),
    deviations: [deviation('dd1', card.id, 'stage', { problem_id: problems[0].id }), deviation('dd2', card.id, 'phase', { reason_id: 'r2', note: 'Customer took a day to approve', explained_at: at(0, 9) })],
    // Phase screens (ref with @) leave out the andon calls, so they open on their phase, not on Now.
    andonCalls: ref.includes('@') ? [] : andonCalls.map((a) => ({ ...a, job_card_id: card.id })),
    contacts: contacts(card.id),
    quoteLines: quoteLines.map((l) => ({ ...l, job_card_id: card.id })),
    waits: [{ id: 'wt0', job_card_id: card.id, reason_id: 'w1', note: null, started_at: at(-1, 11), ended_at: at(-1, 15) }],
    quotations: [quotation],
    comebackSources: [],
    qualityChecks: [],
    handover: null,
    carryItems: card.visit_kind === 'field' ? carryItems(card.id) : [],
    signatures: card.picked_up_at ? [{ id: 'sg1', job_card_id: card.id, purpose: 'pick_up', signer_name: 'Selvi', image: SIGNATURE_PNG, signed_at: card.picked_up_at, recorded_by: 'u1' }] : [],
  };
}

const followUps: FollowUpItem[] = customers.slice(0, 5).map((customer_name, i) => ({
  card: { id: `fd${i}`, job_card_no: `VS-2026-${String(20 + i).padStart(4, '0')}`, customer_name, customer_phone: `98${i}40 6${i}${i}${i}${i}`, service_type_id: 'vs', delivered_at: at(-4 - i, 17) },
  dueAt: at(-1 - i, 10),
  attempts: i === 1 ? [{ id: 'fa1', job_card_id: `fd${i}`, contacted_at: at(-1, 11), channel: 'phone', reached: false, note: 'No answer', purpose: 'follow_up', outcome: null }] : [],
  advised: i % 2 ? ['Front tyre close to wear limit', 'Side stand sensor loose'] : [],
}));

const andonRows: AndonCallRow[] = andonCalls.map((a) => ({ ...a, job_card_no: cards.find((c) => c.id === a.job_card_id)?.job_card_no ?? null, service_type_id: 'vs' }));

const reads: Partial<Record<keyof VehicleServiceApi, (...args: never[]) => unknown>> = {
  listJobCards: () => cards,
  getJobCard: (id: string) => bundle(id),
  jobCardsFor: () => cards.slice(0, 2),
  findUnits: () => [],
  getUnitByTag: () => null,
  findVehicle: () => null,
  listServiceTypes: () => serviceTypes,
  listStages: () => stages,
  listTechnicians: () => technicians,
  listProblemTypes: () => problemTypes,
  listProblemTypeSpares: () => problemTypeSpares,
  listChecklistItems: () => checklist,
  listPhaseLimits: () => phaseLimits,
  listShopCalendars: () => calendars,
  listBranches: () => [{ id: 'b1', name: 'Anna Nagar' }, { id: 'b2', name: 'Velachery' }],
  listDeviationReasons: () => reasons,
  listVendors: () => vendors,
  // KAN-239: make / model list (one retired) and makes typed on vehicles.
  listVehicleModels: (includeRetired?: boolean) =>
    [
      { id: 'vm1', name: 'Ather 450X Gen 3', active: true },
      { id: 'vm2', name: 'Ola S1 Pro', active: true },
      { id: 'vm3', name: 'TVS iQube', active: true },
      { id: 'vm4', name: 'Okinawa Praise Pro', active: false },
    ].filter((m) => includeRetired || m.active),
  saveVehicleModel: async () => undefined,
  listTypedMakeModels: () => ['Ather 450X Gen 3', 'Ivoomi', 'Ivoomi', 'ivoomi ', 'Optima CXER', null],
  listWaitingReasons: () => waitingReasons,
  listDeviations: () => deviationRows,
  listBoard: () => board,
  listMyBoard: () => board,
  // KAN-125: without it My work crashed to a blank page in the audit.
  listMyPendingActions: () => [],
  listComponentSpares: () => componentSpares,
  listMySpares: () => mySpares,
  myTechnicianId: () => 't1',
  listLogins: () => [{ id: 'u1', email: 'ravi@example.com', full_name: 'Ravi Kumar' }, { id: 'u2', email: 'mani@example.com', full_name: null }, { id: 'u3', email: 'lakshmi@example.com', full_name: 'Lakshmi N' }],
  listAndonCalls: () => andonRows,
  listKaizens: () => kaizens,
  getKaizen: (id: string) => ({ kaizen: kaizens.find((k) => k.id === id) ?? kaizens[0], links: [] }),
  findJobCardIssues: () => null,
  listDelivered: () => cards.slice(0, 6).map((c, i) => ({ card: { ...c, status: 'closed', delivered_at: at(-i, 17), firm_delivery_at: at(-i, 18) }, stageLogs: stageLogsByCard[c.id], phaseLog: [], contacts: [] })),
  listTechnicianPlans: () => [],
  listFollowUps: () => followUps,
  listSkillWork: () => skillWork,
  listNonProductiveReasons: () => nonProductiveReasons,
  listTechnicianTime: () => timeData,
  listTechnicianCosts: () => technicianCosts,
  listChecks: (id: string) => bundle(id).checks,
  listSkillLevels: (technicianId?: string) => skillLevels.filter((l) => !technicianId || l.technician_id === technicianId),
  listSkillPlans: (technicianId?: string) => skillPlans.filter((p) => !technicianId || p.technician_id === technicianId),
};

// KAN-109 skill matrix: Ravi does charger ports and brake pads, Mani is learning charger ports.
const skillJobsOf = (tech: string, type: string, n: number, minutes: number, passed: boolean[]) =>
  Array.from({ length: n }, (_, i) => ({ id: `sk-${tech}-${type}-${i}`, card: `skc-${tech}-${type}-${i}`, tech, type, minutes, passed: passed[i % passed.length], day: -(i * 9 + 2) }));
const skillRows = [
  ...skillJobsOf('t1', 'pt2', 5, 110, [true]),
  ...skillJobsOf('t1', 'pt1', 4, 80, [true, true, false]),
  ...skillJobsOf('t2', 'pt2', 2, 170, [false, true]),
  ...skillJobsOf('t2', 'pt1', 6, 85, [true]),
  ...skillJobsOf('t3', 'pt5', 3, 230, [true]),
];
const skillWork: SkillWorkData = {
  cards: skillRows.map((r) => ({ id: r.card, service_type_id: r.type === 'pt5' ? 'bs' : 'vs', delivered_at: at(r.day, 17) })),
  problems: skillRows.map((r) => ({ id: r.id, job_card_id: r.card, technician_id: r.tech, problem_type_id: r.type, estimated_hours: null, approval: 'approved', status: 'fixed' })),
  stageLogs: skillRows.map((r) => ({ problem_id: r.id, technician_id: r.tech, started_at: at(r.day, 10), ended_at: new Date(Date.parse(at(r.day, 10)) + r.minutes * 60000).toISOString() })),
  checkItems: skillRows.map((r) => ({ problem_id: r.id, passed: r.passed, checked_at: at(r.day, 15) })),
  cameBack: [],
};
const skillLevels: SkillLevelRecord[] = [
  { id: 'sl1', technician_id: 't1', problem_type_id: 'pt2', level: 3, suggested_level: 3, note: 'Five charger ports alone, all passed the quality check', set_by: 'u0', set_at: at(-20, 11) },
  { id: 'sl2', technician_id: 't1', problem_type_id: 'pt1', level: 4, suggested_level: 2, note: 'Trains new joiners on brakes', set_by: 'u0', set_at: at(-15, 11) },
  { id: 'sl3', technician_id: 't2', problem_type_id: 'pt2', level: 1, suggested_level: 1, note: 'Started on charger ports with Ravi', set_by: 'u0', set_at: at(-40, 11) },
  { id: 'sl4', technician_id: 't2', problem_type_id: 'pt2', level: 2, suggested_level: 1, note: 'Second job done with little help', set_by: 'u0', set_at: at(-10, 11) },
];
const skillPlans: SkillPlan[] = [
  { id: 'sp1', technician_id: 't2', problem_type_id: 'pt2', target_level: 3, action: 'Work with Ravi on the next 3 charger ports, then do 2 alone', due_date: at(30, 12).slice(0, 10), next_review_on: at(-1, 12).slice(0, 10), review_note: null, created_at: at(-40, 12), closed_at: null, close_note: null },
];

/** The service API over the sample data: reads return it, writes resolve and change nothing. */
// KAN-111: technician time and cost, the last few days.
const nonProductiveReasons: NonProductiveReason[] = [
  { id: 'np1', name: 'Waiting for a job', sort_order: 10, active: true },
  { id: 'np2', name: 'Waiting for spares or tools', sort_order: 20, active: true },
  { id: 'np3', name: 'Training', sort_order: 30, active: true },
  { id: 'np4', name: 'Cleaning and 5S', sort_order: 40, active: true },
];
const monthStart = (() => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
})();
const timeData: TechnicianTimeData = {
  logs: [0, -1, -2, -3].flatMap((d) => [
    { technician_id: 't1', started_at: at(d, 9, 15), ended_at: d === 0 ? null : at(d, 12, 40) },
    { technician_id: 't1', started_at: at(d, 14, 10), ended_at: at(d, 17, 30) },
    { technician_id: 't2', started_at: at(d, 9, 30), ended_at: at(d, 11, 0) },
    { technician_id: 't2', started_at: at(d, 15, 0), ended_at: at(d, 19, 45) },
    { technician_id: 't3', started_at: at(d, 10, 0), ended_at: at(d, 16, 0) },
  ]),
  activities: [
    { id: 'ta1', technician_id: 't2', reason_id: 'np1', note: null, started_at: at(-1, 11, 0), ended_at: at(-1, 12, 30) },
    { id: 'ta2', technician_id: 't2', reason_id: 'np3', note: 'BMS diagnostics course', started_at: at(-2, 11, 0), ended_at: at(-2, 13, 0) },
    { id: 'ta3', technician_id: 't1', reason_id: 'np4', note: null, started_at: at(-1, 17, 30), ended_at: at(-1, 18, 15) },
    { id: 'ta4', technician_id: 't2', reason_id: 'np2', note: null, started_at: at(0, 11, 0), ended_at: null },
  ],
  leave: [{ id: 'lv1', technician_id: 't3', day: at(-4, 12).slice(0, 10), portion: 'full', note: 'Family function' }],
  labour: [
    { technician_id: 't1', worked_at: at(-1, 10), hours: 3.5, amount: 2275 },
    { technician_id: 't1', worked_at: at(-2, 15), hours: 2, amount: 1300 },
    { technician_id: 't2', worked_at: at(-1, 16), hours: 4, amount: 2600 },
    { technician_id: 't3', worked_at: at(-2, 11), hours: 5, amount: 2750 },
    { technician_id: null, worked_at: at(-3, 12), hours: 1, amount: 650 },
  ],
};
const technicianCosts: TechnicianCost[] = [
  { id: 'tc1', technician_id: 't1', monthly_cost: 32000, effective_from: monthStart, note: 'Salary + ESI + PF', set_at: at(-10, 9) },
  { id: 'tc2', technician_id: 't2', monthly_cost: 26000, effective_from: '2026-04-01', note: null, set_at: at(-200, 9) },
];

export const fakeApi = new Proxy({} as VehicleServiceApi, {
  get: (_t, name: string) => async (...args: never[]) => {
    const read = reads[name as keyof VehicleServiceApi];
    return read ? structuredClone(read(...args)) : undefined;
  },
});

/** KAN-230: My work where a Repair stage of t1 runs since an earlier day on a card with no problem assigned (hidden before). */
export const hiddenRunningApi = new Proxy(fakeApi, {
  get: (target, name: string) =>
    name === 'listMyBoard'
      ? async () => {
          const b = structuredClone(board).map((x) => ({ ...x, stageLogs: x.stageLogs.map((l) => (l.technician_id === 't1' && !l.ended_at ? { ...l, ended_at: at(0, 9) } : l)) }));
          const c = b[0].card;
          b[0].stageLogs = [...b[0].stageLogs, { id: 'hidden-run', job_card_id: c.id, stage_id: `${c.service_type_id}-40`, problem_id: null, technician_id: 't1', started_at: at(-9, 12, 20), ended_at: null, notes: null } as (typeof b)[0]['stageLogs'][0]];
          return b;
        }
      : (target as unknown as Record<string, unknown>)[name],
});

/** The same job card with questions: one failed with its photo, two open. */
const questionChecks: JobCardCheck[] = checklist
  .filter((c) => c.id.startsWith('cq'))
  .map((c, k) => ({
    id: `q${k}`, job_card_id: 'jc1', problem_id: null, checklist_item_id: c.id, label: c.label, sort_order: c.sort_order, answer_format: c.answer_format, problem_answer: c.problem_answer, photo_when_not_ok: c.photo_when_not_ok,
    result: k === 1 ? 'not_ok' : null, notes: k === 1 ? 'Water under the board' : null, photo_path: k === 1 ? 'jc1/q1/p.jpg' : null, raised_problem_id: null, checked_at: null,
  }));
export const questionsApi = new Proxy(fakeApi, {
  get: (target, name: string) =>
    name === 'getJobCard'
      ? async (id: string) => ({ ...(await target.getJobCard(id)), checks: structuredClone(questionChecks) })
      : name === 'listChecks'
        ? async () => structuredClone(questionChecks)
        : name === 'uploadCheckPhoto'
          ? async (check: JobCardCheck) => `${check.job_card_id}/${check.id}/new.jpg`
          : name === 'getCheckPhoto'
            ? async () => new Promise<Blob>((done) => {
                const canvas = document.createElement('canvas');
                canvas.width = 400;
                canvas.height = 300;
                canvas.getContext('2d')?.fillRect(0, 0, 400, 300);
                canvas.toBlob((b) => done(b as Blob), 'image/jpeg');
              })
            : (target as unknown as Record<string, unknown>)[name],
});
export const runningInspection = (): MyInspection => ({
  card: { ...cards[0], phase: 'inspection' },
  running: { id: 'ql', job_card_id: 'jc1', stage_id: 'vs-20', problem_id: null, technician_id: 't1', started_at: at(0, 9), ended_at: null, notes: null } as MyInspection['running'],
  carriedOver: false,
});
export const inspectionStage = stages.find((s) => s.inspection_stage) ?? null;

/** A job card in Inspection for a controller, with no checks and none set up. */
export const noChecksApi = new Proxy(fakeApi, {
  get: (target, name: string) =>
    name === 'addGeneralChecklist'
      ? async () => 0
      : name === 'getJobCard'
        ? async (id: string) => {
            const b = await target.getJobCard(id);
            return { ...b, checks: [], card: { ...b.card, unit: { id: 'u-nc', tag_no: 'U-000001', kind: 'controller', description: null, manufacturer_serial: null, label_printed_at: at(-1, 10) } } };
          }
        : (target as unknown as Record<string, unknown>)[name],
});

export const fullAccess = { canView: true, canManageJobCards: true, canRecordCharges: true, canManageSetup: true, canRecordOwnWork: true, canSeeCost: true, isAdmin: true };
export const technicianAccess = { canView: true, canManageJobCards: false, canRecordCharges: false, canManageSetup: false, canRecordOwnWork: true, isAdmin: false };
