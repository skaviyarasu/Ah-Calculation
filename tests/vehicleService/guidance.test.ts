import { describe, expect, it } from 'vitest';
import { actionItems, inspectionTabLabel, leaveInspectionWarning, missingEstimate } from '../../src/lib/vehicleService/index.ts';
import type { Problem } from '../../src/lib/vehicleService/index.ts';

// KAN-104: guidance found missing in the first live test.

describe('inspection guidance', () => {
  it('labels an empty inspection as having no checks', () => {
    expect(inspectionTabLabel({ total: 0, answered: 0, notOk: 0 })).toBe('Inspection (no checks)');
    expect(inspectionTabLabel({ total: 4, answered: 1, notOk: 0 })).toBe('Inspection (1/4)');
  });

  it('warns before leaving inspection with nothing done or checks open', () => {
    expect(leaveInspectionWarning({ total: 0, answered: 0, notOk: 0 })).toMatch(/No inspection checks/);
    expect(leaveInspectionWarning({ total: 3, answered: 1, notOk: 0 })).toBe('2 of 3 inspection checks are not answered yet.');
    expect(leaveInspectionWarning({ total: 1, answered: 0, notOk: 0 })).toBe('1 of 1 inspection check is not answered yet.');
    expect(leaveInspectionWarning({ total: 3, answered: 3, notOk: 1 })).toBeNull();
  });
});

const p = (over: Partial<Problem>): Problem =>
  ({
    id: 'p',
    description: 'x',
    approval: 'approved',
    spares_state: 'in_hand',
    outsourced: false,
    outsource_sent_at: null,
    outsource_returned_at: null,
    estimated_hours: 1,
    ...over,
  }) as Problem;

describe('action items', () => {
  it('names each problem that needs someone to act, with the action', () => {
    const items = actionItems([
      p({ id: 'a', description: 'Brakes', spares_state: 'not_checked' }),
      p({ id: 'b', description: 'Ready one' }),
      p({ id: 'c', description: 'Declined', approval: 'declined', spares_state: 'not_checked' }),
      p({ id: 'd', description: 'Pending', approval: 'pending' }),
      p({ id: 'e', description: 'Order', spares_state: 'to_order' }),
      p({ id: 'f', description: 'Vendor', outsourced: true }),
      p({ id: 'g', description: 'Waiting', spares_state: 'ordered' }),
    ]);
    expect(items.map((i) => [i.number, i.description])).toEqual([
      [1, 'Brakes'],
      [4, 'Pending'],
      [5, 'Order'],
      [6, 'Vendor'],
    ]);
    expect(items[0].action).toMatch(/check the spares/);
    expect(items[1].action).toMatch(/customer’s decision/);
    expect(items[2].action).toMatch(/order the spares/);
    expect(items[3].action).toMatch(/vendor/);
  });
});

describe('missing estimate', () => {
  it('flags no or zero estimate', () => {
    expect(missingEstimate({ estimated_hours: null })).toBe(true);
    expect(missingEstimate({ estimated_hours: 0 })).toBe(true);
    expect(missingEstimate({ estimated_hours: 0.5 })).toBe(false);
  });
});

describe('KAN-238: the Now tab count', () => {
  it('counts each open andon call, a customer to tell, unexplained deviations once, and a flow that needs action', async () => {
    const { nowAttention } = await import('../../src/lib/vehicleService/index.ts');
    expect(nowAttention({ openAndon: 0, contactDue: false, unexplained: 0, flow: 'on_track' })).toBe(0);
    expect(nowAttention({ openAndon: 2, contactDue: true, unexplained: 3, flow: 'blocked' })).toBe(5);
    expect(nowAttention({ openAndon: 0, contactDue: false, unexplained: 0, flow: 'at_risk' })).toBe(0);
    expect(nowAttention({ openAndon: 0, contactDue: false, unexplained: 0, flow: 'will_be_late' })).toBe(1);
    expect(nowAttention({ openAndon: 0, contactDue: false, unexplained: 0, flow: null })).toBe(0);
  });
});
