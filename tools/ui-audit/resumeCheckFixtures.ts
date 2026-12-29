/** Sample LFP reports for Check before resume (KAN-269): one stopped cell per answer. */
import type { ResumeCheckProps } from '../../src/components/ResumeCheck.tsx';
import lfpRules from '../../rules/GroupingRules-LFP.yaml?raw';

type Row = [v: number, i: number, q: number, step: number, seconds: number];
const START = Date.UTC(2026, 11, 28, 5, 0, 0);
const STEP1: Row[] = [[3281, 0, 0, 1, 0], [3400, 7500, 9000, 1, 4300], [3655, 7500, 11400, 1, 5500], [3640, 0, 11520, 1, 5600]];
const STEP2: Row[] = [[3600, 0, 0, 2, 5612], [3440, 0, 0, 2, 5900]];
const discharge = (q: number, v: number): Row[] =>
  Array.from({ length: 15 }, (_, k): Row => [Math.round(3400 + ((v - 3400) * k) / 14), -10000, Math.round((q * (k + 1)) / 15), 3, Math.round(5912 + ((q * (k + 1)) / 15) * 0.36)]);
const FULL3 = discharge(15000, 2801);
const REST: Row[] = [[2850, 0, 0, 4, 11313], [2860, 0, 0, 4, 11325], [2870, 0, 0, 4, 11337], [2900, 0, 0, 4, 11600]];

const file = (name: string, rows: Row[]) =>
  new File([['Voltage(mV),Current(mA),Capacity(mAh),Current Step,Time', ...rows.map(([v, i, q, s, t]) => [v, i, q, s, new Date(START + t * 1000).toISOString().slice(0, 19).replace('T', ' ')].join(','))].join('\r\n')], name);

export const resumeCheckFiles = (): File[] => [
  file('0-5-1_1.csv', [...STEP1, ...STEP2, ...discharge(6200, 3250)]),
  file('0-5-2_1.csv', [...STEP1, ...STEP2, ...discharge(14100, 3080)]),
  file('0-5-3_1.csv', [...STEP1, ...STEP2, ...FULL3, ...REST.slice(0, 2)]),
  file('0-5-4_1.csv', [...STEP1, ...STEP2, ...FULL3, ...REST, [3300, 7500, 9700, 5, 16000]]),
  file('0-5-5_1.csv', [...STEP1, ...STEP2, ...FULL3, ...REST, [3655, 7500, 14900, 5, 18700], [3640, 0, 15050, 5, 18800]]),
  file('0-5-6_2.csv', STEP1),
];

export const resumeCheckProps: ResumeCheckProps = {
  loadRules: async () => ({
    LFP: { id: 'rules-1', chemistry: 'LFP', file_name: 'GroupingRules-LFP.yaml', yaml_text: lfpRules, uploaded_by_email: null, uploaded_at: '2026-12-29T09:00:00Z' },
  }),
  publishRules: async () => undefined,
};
