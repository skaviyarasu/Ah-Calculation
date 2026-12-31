import { describe, expect, it } from 'vitest';
import { ANSWER_CHOICES, answerChoiceOf, answerFieldsOf, canMovePhaseBack, canRaiseProblem, checkProgress, checksFor, hasAction, nextPhase, notePrompt, pendingActionBlocker, pendingActions, phaseBlocker, phasesOf, photoMissing, previousPhase, resultLabel, resultsFor } from '../../src/lib/vehicleService/index.ts';
import type { JobCard, JobCardCheck, JobCardPhase, Problem, VehicleServiceAccess } from '../../src/lib/vehicleService/index.ts';

const check = (id: string, problem: string | null, result: JobCardCheck['result'], sort = 0, raised: string | null = null): JobCardCheck => ({
  id,
  job_card_id: 'jc',
  problem_id: problem,
  checklist_item_id: null,
  label: `check ${id}`,
  sort_order: sort,
  result,
  notes: null,
  raised_problem_id: raised,
  checked_at: null,
});

const access = (over: Partial<VehicleServiceAccess> = {}): VehicleServiceAccess => ({
  canView: true,
  canRecordOwnWork: false,
  canManageJobCards: false,
  canRecordCharges: false,
  canManageSetup: false,
  isAdmin: false,
  ...over,
});
const advisor = access({ canManageJobCards: true });
const admin = access({ canManageJobCards: true, canRecordCharges: true, canManageSetup: true, isAdmin: true });
const card = (phase: JobCardPhase, status: JobCard['status'] = 'open') => ({ phase, status }) as JobCard;
const problem = { id: 'p1', problem_type_id: 'pt' } as Problem;

describe('inspection checklists', () => {
  const checks = [check('a', 'p1', 'ok', 2), check('b', 'p1', null, 1), check('c', null, 'not_ok'), check('d', null, 'na')];

  it('lists a problem’s checks and the general checks in checklist order', () => {
    expect(checksFor(checks, 'p1').map((c) => c.id)).toEqual(['b', 'a']);
    expect(checksFor(checks, null).map((c) => c.id)).toEqual(['c', 'd']);
  });

  it('counts answered and Not OK checks', () => {
    expect(checkProgress(checks)).toEqual({ total: 4, answered: 3, notOk: 1 });
  });

  it('raises only Not OK general checks, once', () => {
    expect(canRaiseProblem(check('x', null, 'not_ok'))).toBe(true);
    expect(canRaiseProblem(check('x', null, 'not_ok', 0, 'p9'))).toBe(false);
    expect(canRaiseProblem(check('x', 'p1', 'not_ok'))).toBe(false);
    expect(canRaiseProblem(check('x', null, 'ok'))).toBe(false);
  });
});

describe('phases', () => {
  it('steps through the phases in order', () => {
    expect(nextPhase('inspection')).toBe('quotation');
    expect(nextPhase('in_service')).toBeNull();
    expect(previousPhase('quotation')).toBe('inspection');
    expect(previousPhase('inspection')).toBeNull();
  });

  it('blocks Quotation until there is a problem and every check is answered', () => {
    expect(phaseBlocker({ card: card('inspection'), problems: [], checks: [] }, advisor)).toMatch(/at least one problem/);
    expect(phaseBlocker({ card: card('inspection'), problems: [problem], checks: [check('a', 'p1', null), check('b', null, null)] }, advisor)).toMatch(/2 not answered/);
    expect(phaseBlocker({ card: card('inspection'), problems: [problem], checks: [check('a', 'p1', 'ok'), check('b', null, 'na')] }, advisor)).toBeNull();
  });

  it('needs a problem type on every problem before leaving inspection (KAN-113)', () => {
    const untyped = { id: 'p2', problem_type_id: null } as Problem;
    expect(phaseBlocker({ card: card('inspection'), problems: [problem, untyped, { ...untyped, id: 'p3' }], checks: [] }, advisor)).toMatch(/problem type first \(2 without a type\)/);
  });

  it('lets only advisors move forward, only while open, and not past the last phase', () => {
    const ok = { problems: [problem], checks: [] };
    expect(phaseBlocker({ card: card('inspection'), ...ok }, access({ canRecordCharges: true }))).toMatch(/service advisor/);
    expect(phaseBlocker({ card: card('quotation', 'completed'), ...ok }, advisor)).toMatch(/while the job card is open/);
    expect(phaseBlocker({ card: card('in_service'), ...ok }, advisor)).toMatch(/last phase/);
  });

  it('lets only admins move back, while open', () => {
    expect(canMovePhaseBack({ card: card('quotation') }, admin)).toBe(true);
    expect(canMovePhaseBack({ card: card('quotation') }, advisor)).toBe(false);
    expect(canMovePhaseBack({ card: card('inspection') }, admin)).toBe(false);
    expect(canMovePhaseBack({ card: card('quotation', 'completed') }, admin)).toBe(false);
  });

  describe('per service type', () => {
    const es = phasesOf({ phases: ['in_service', 'inspection', 'scheduled'] });

    it('keeps the phases of the type in process order, all five when none are given', () => {
      expect(es).toEqual(['inspection', 'scheduled', 'in_service']);
      expect(phasesOf(null)).toHaveLength(5);
      expect(phasesOf({ phases: [] })).toHaveLength(5);
    });

    it('skips the phases the type does not use', () => {
      expect(nextPhase('inspection', es)).toBe('scheduled');
      expect(previousPhase('in_service', es)).toBe('scheduled');
      expect(nextPhase('quotation', es)).toBeNull();
      expect(canMovePhaseBack({ card: card('scheduled') }, admin, es)).toBe(true);
      expect(canMovePhaseBack({ card: card('inspection') }, admin, es)).toBe(false);
    });

    it('checks the inspection when leaving Inspection, whatever comes next', () => {
      expect(phaseBlocker({ card: card('inspection'), problems: [], checks: [] }, advisor, es)).toMatch(/at least one problem/);
      expect(phaseBlocker({ card: card('scheduled'), problems: [], checks: [] }, advisor, es)).toBeNull();
      const noInspection = phasesOf({ phases: ['scheduled', 'in_service'] });
      expect(phaseBlocker({ card: card('scheduled'), problems: [], checks: [] }, advisor, noInspection)).toBeNull();
      expect(phaseBlocker({ card: card('in_service'), problems: [problem], checks: [] }, advisor, es)).toMatch(/last phase/);
    });
  });
});

describe('checks with an action (KAN-125)', () => {
  const plain = check('a', null, null);
  const charge = { ...check('b', null, 'action_pending'), action_label: 'Charge the battery' };
  it('offers the action answers only on a check with an action', () => {
    expect(hasAction(plain)).toBe(false);
    expect(hasAction({ action_label: '  ' })).toBe(false);
    expect(resultsFor(plain)).toEqual(['ok', 'not_ok', 'na']);
    expect(resultsFor(charge)).toEqual(['ok', 'action_pending', 'action_done', 'not_ok', 'na']);
  });
  it("reads Not OK as Couldn't do it on an action", () => {
    expect(resultLabel(plain, 'not_ok')).toBe('Not OK');
    expect(resultLabel(charge, 'not_ok')).toBe("Couldn't do it");
    expect(resultLabel(charge, 'action_pending')).toBe('Action started');
    expect(notePrompt(charge, 'not_ok')).toMatch(/could not be done/);
    expect(notePrompt(plain, 'not_ok')).toMatch(/what is wrong/);
  });
  it('counts running actions as answered but holding', () => {
    expect(checkProgress([plain, charge]).answered).toBe(1);
    expect(pendingActions([plain, charge])).toBe(1);
    expect(pendingActionBlocker([plain, charge])).toMatch(/Charge the battery still in progress/);
    expect(pendingActionBlocker([plain])).toBeNull();
  });
  it('can raise a Not OK action check as a problem', () => {
    expect(canRaiseProblem({ ...charge, result: 'not_ok' })).toBe(true);
  });
});

describe('questions and photos', () => {
  const yesIsProblem = { action_label: null, answer_format: 'yes_no' as const, problem_answer: 'yes' as const };
  const noIsProblem = { ...yesIsProblem, problem_answer: 'no' as const };
  const read = (c: typeof yesIsProblem | typeof noIsProblem) => resultsFor(c).map((r) => [resultLabel(c, r), r]);
  it('always offers Yes, No, N/A in this order; the problem answer is stored as not_ok', () => {
    expect(read(yesIsProblem)).toEqual([['Yes', 'not_ok'], ['No', 'ok'], ['N/A', 'na']]);
    expect(read(noIsProblem)).toEqual([['Yes', 'ok'], ['No', 'not_ok'], ['N/A', 'na']]);
  });
  it('a check without a format keeps OK / Not OK / N/A', () => {
    expect(resultsFor({}).map((r) => resultLabel({}, r))).toEqual(['OK', 'Not OK', 'N/A']);
  });
  it('asks for the photo only when set up, and once', () => {
    expect(photoMissing({ photo_when_not_ok: true, photo_path: null }, false)).toBe(true);
    expect(photoMissing({ photo_when_not_ok: true, photo_path: null }, true)).toBe(false);
    expect(photoMissing({ photo_when_not_ok: true, photo_path: 'a/b/c.jpg' }, false)).toBe(false);
    expect(photoMissing({ photo_when_not_ok: false }, false)).toBe(false);
  });
  it('set-up choices translate both ways', () => {
    for (const { value } of ANSWER_CHOICES) expect(answerChoiceOf(answerFieldsOf(value))).toBe(value);
    expect(answerChoiceOf({})).toBe('ok');
  });
});
