/**
 * Cell matching module (KAN-169): pure calculations for the new way of grading cells and
 * assembling packs, built beside the current Cell grading and Ah Balancer (owner, 21 Dec 2026).
 * The database comes from the canonical model (DATA-7); nothing here reads or writes it.
 */
export * from './stats.ts';
export * from './fastR.ts';
export * from './midV.ts';
export * from './selfDischarge.ts';
export * from './irSpread.ts';
export * from './balancing.ts';
