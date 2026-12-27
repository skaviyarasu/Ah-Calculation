// KAN-246: sample cells for the Pack balancing screen check: 72 LFP cells of one grade (as written on the cells).
let x = 11;
const rnd = () => (x = (x * 9301 + 49297) % 233280) / 233280;
const lines = Array.from({ length: 72 }, (_, i) => `0-5-${i + 1}\t${(14.95 + rnd() * 0.15).toFixed(3)}\t${(3.30 + rnd() * 0.02).toFixed(3)}\t${(4.6 + rnd() * 0.9).toFixed(1)}`);
export const PACK_BALANCING_SAMPLE = { s: '16', p: '4', tol: '20', ir: '1.0', text: lines.join('\n') };
