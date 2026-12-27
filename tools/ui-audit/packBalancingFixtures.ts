// KAN-246: sample readings for the Pack balancing screen check: a 16S4P pack of one LFP grade (Ah, V, IR as written on the cells).
import { demoGrid, iterate } from '../../src/lib/cellMatching/groupBalance.ts';

const grid = demoGrid(16, 4, 11);
const base = { customer: 'Sample customer', jobCard: 'JC-101', date: '2026-12-27', spec: '51.2V 60Ah LFP', s: 16, p: 4, tol: 20, irTol: 0.05 };
export const PACK_BALANCING_SAMPLE = { ...base, grid };
export const PACK_BALANCING_BALANCED = { ...base, grid: iterate(grid).grid };
