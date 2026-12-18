/**
 * Sample data for the Unassigned cells (NA) page (KAN-164): batch 0-5 of 17 Dec 2026 graded with
 * the LFP rules as they were before KAN-163 (no Fast_R band R4), so the page suggests BD.
 */
import type { UnassignedCellsProps } from '../../src/components/UnassignedCells.tsx';
import type { GradingRun } from '../../src/components/GradingHistory.tsx';
import lfpRules from '../../rules/GroupingRules-LFP.yaml?raw';

const BEFORE = lfpRules.replace(/\r\n/g, '\n').replace(/ {2}- name: "[ABCZY]D".*?\n\n/gs, '');

const REPORT = `Number,3Capacity(mAh),4Fast_R(mOhm),CC_Ratio_Corr(%),ERROR,Category
0-5-1,14900,3.4,100,---,AA
0-5-2,14979,3.1,100,---,BA
0-5-3,15058,2.9,100,---,BA
0-5-4,14982,7,100,---,NA
0-5-7,15033,4.6,100,---,BB
0-5-9,15022,6.5,100,---,BC
0-5-11,15033,7.1,100,---,NA
0-5-14,15010,7.1,100,---,NA
0-5-16,15004,7.4,100,---,NA
0-5-19,15026,7.7,100,---,NA
0-5-20,15051,6.6,100,---,NA
0-5-21,14982,9.7,100,---,NA
0-5-22,15023,7.1,100,---,NA
0-5-23,14924,10.3,100,---,NA
0-5-25,14990,7.7,99.43,---,NA
`;

const run = {
  id: 'run-05',
  created_at: '2026-12-17T10:05:00Z',
  user_email: null,
  chemistry: 'LFP',
  rules_file_name: 'GroupingRules-LFP.yaml',
  input_kind: 'per_cell_reports',
  input_file_name: '25 per-cell reports',
  input_file_count: 25,
  input_file_names: null,
  cells_read: 15,
  cells_removed: 0,
  cells_not_converted: 0,
  cells_grouped: 5,
  group_counts: {},
  unassigned_count: 10,
  report_path: 'runs/run-05.csv',
  rerun_of: null,
} as unknown as GradingRun;

export const naCellsProps: UnassignedCellsProps = {
  listRuns: async () => [run],
  runFileText: async () => REPORT,
  loadRules: async () => ({
    LFP: { id: 'rules-1', chemistry: 'LFP', file_name: 'GroupingRules-LFP.yaml', yaml_text: BEFORE, uploaded_by_email: null, uploaded_at: '2026-12-09T09:00:00Z' },
  }),
  publishRules: async () => undefined,
};
