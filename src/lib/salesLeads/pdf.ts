/**
 * KAN-141 / KAN-143: the price list PDF for one lead (A4; a new page after about 30 batteries): Genie logo
 * header, the lead, the date and valid-until date, each battery with its price before GST, GST and price with
 * GST, and the note that prices are valid for 7 days. jsPDF is loaded only when a price list is made.
 * KAN-232 / KAN-233: the warranty quoted (with its terms) and, for lists with quantities, how many of each, the line
 * amounts and the totals. Lists sent before quantities keep the one-pack layout when sent again.
 */
import type { SentLine } from './index.ts';
import { PRICE_LIST_VALID_DAYS, dateText, rs } from './index.ts';
import { monthsText, whText } from '../priceCalculator/index.ts';

export interface PriceListDoc {
  lead: { name: string; phone: string; location: string | null; company?: string | null };
  preparedBy: string;
  date: Date;
  validUntil: Date;
  lines: SentLine[];
  /** KAN-232: the warranty quoted. */
  warranty?: { name: string; months: number | null; terms: string | null } | null;
  /** KAN-233: totals of the quantities (null = a list without quantities). */
  totals?: { amount: number; gst: number; withGst: number; kwh: number } | null;
  /** The Genie wordmark (white, for the navy band) as a PNG data URL; the name "Genie" is written when missing. */
  logo?: string | null;
}

const NAVY: [number, number, number] = [0, 0, 128];
const GREY: [number, number, number] = [90, 90, 100];
/** genie-wordmark-reversed.png is 256 × 70. */
const LOGO_RATIO = 70 / 256;

/** The price list as a PDF file (Blob). */
export async function priceListPdf(doc: PriceListDoc): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  const left = 15;
  const right = 195;

  // Navy band with the logo and the title
  pdf.setFillColor(...NAVY);
  pdf.rect(0, 0, 210, 26, 'F');
  if (doc.logo) {
    const w = 44;
    pdf.addImage(doc.logo, 'PNG', left, 13 - (w * LOGO_RATIO) / 2, w, w * LOGO_RATIO);
  } else {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(22);
    pdf.setTextColor(255, 255, 255);
    pdf.text('Genie', left, 16);
  }
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14);
  pdf.setTextColor(255, 255, 255);
  pdf.text('Battery price list', right, 15.5, { align: 'right' });

  let y = 36;
  pdf.setFontSize(10);
  const pair = (label: string, value: string, x: number, at: number) => {
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(...GREY);
    pdf.text(label, x, at);
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(0, 0, 0);
    pdf.text(value, x + 24, at, { maxWidth: 70 });
  };
  const leftRows: [string, string][] = [['For', doc.lead.name]];
  if (doc.lead.company) leftRows.push(['Company', doc.lead.company]);
  leftRows.push(['Phone', doc.lead.phone]);
  if (doc.lead.location) leftRows.push(['Location', doc.lead.location]);
  const rightRows: [string, string][] = [
    ['Date', dateText(doc.date)],
    ['Valid until', dateText(doc.validUntil)],
    ['Prepared by', doc.preparedBy || '-'],
  ];
  if (doc.warranty) rightRows.push(['Warranty', doc.warranty.name]);
  const rows = Math.max(leftRows.length, rightRows.length);
  for (let i = 0; i < rows; i++) {
    if (leftRows[i]) pair(leftRows[i][0], leftRows[i][1], left, y);
    if (rightRows[i]) pair(rightRows[i][0], rightRows[i][1], 110, y);
    y += 6;
  }

  // Table. With quantities: Battery | Qty | Price of one | Amount before GST | GST | Amount with GST.
  // Without (lists sent before KAN-233): Battery | Wh | Price before GST | GST | Price with GST.
  const withQty = !!doc.totals;
  const cols = withQty
    ? [
        { title: 'Battery', x: left + 2, align: 'left' as const },
        { title: 'Qty', x: 80, align: 'right' as const },
        { title: 'Price of one', x: 108, align: 'right' as const },
        { title: 'Before GST', x: 138, align: 'right' as const },
        { title: 'GST', x: 164, align: 'right' as const },
        { title: 'With GST', x: right - 2, align: 'right' as const },
      ]
    : [
        { title: 'Battery', x: left + 2, align: 'left' as const },
        { title: 'Wh', x: 74, align: 'right' as const },
        { title: 'Price before GST', x: 112, align: 'right' as const },
        { title: 'GST', x: 153, align: 'right' as const },
        { title: 'Price with GST', x: right - 2, align: 'right' as const },
      ];
  const size = withQty ? 9 : 10;
  const header = (at: number) => {
    pdf.setFillColor(...NAVY);
    pdf.rect(left, at - 5.5, right - left, 8, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(size);
    pdf.setTextColor(255, 255, 255);
    for (const c of cols) pdf.text(c.title, c.x, at, { align: c.align });
    pdf.setTextColor(0, 0, 0);
  };
  y += 6;
  header(y);
  y += 3;
  for (const [i, l] of doc.lines.entries()) {
    if (y > 265) {
      pdf.addPage();
      y = 20;
      header(y);
      y += 3;
    }
    y += 7;
    if (i % 2 === 1) {
      pdf.setFillColor(242, 243, 248);
      pdf.rect(left, y - 5, right - left, 7, 'F');
    }
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(size);
    const cells = withQty
      ? [l.label, String(l.quantity), rs(l.price), rs(l.amount ?? 0), rs(l.amount_gst ?? 0), rs(l.amount_with_gst ?? 0)]
      : [l.label, whText(l.wh), rs(l.price), `${rs(l.gst)} (${l.gst_pct}%)`, rs(l.with_gst)];
    cells.forEach((text, k) => {
      if (k === cells.length - 1) pdf.setFont('helvetica', 'bold');
      pdf.text(text, cols[k].x, y, { align: cols[k].align });
    });
  }
  y += 4;
  pdf.setDrawColor(200, 200, 210);
  pdf.setLineWidth(0.2);
  pdf.line(left, y, right, y);

  if (doc.totals) {
    const pcts = [...new Set(doc.lines.map((l) => Number(l.gst_pct)))].sort((a, b) => a - b).join('% / ');
    const rows: [string, string][] = [
      ['Total before GST', rs(doc.totals.amount)],
      [`GST (${pcts}%)`, rs(doc.totals.gst)],
      ['Total with GST', rs(doc.totals.withGst)],
    ];
    for (const [k, [label, value]] of rows.entries()) {
      y += 6;
      pdf.setFont('helvetica', k === 2 ? 'bold' : 'normal');
      pdf.setFontSize(10);
      pdf.setTextColor(0, 0, 0);
      pdf.text(label, 150, y, { align: 'right' });
      pdf.text(value, right - 2, y, { align: 'right' });
    }
    y += 2;
  }

  if (doc.warranty) {
    y += 8;
    if (y > 260) {
      pdf.addPage();
      y = 20;
    }
    const len = monthsText(doc.warranty.months);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.setTextColor(...NAVY);
    pdf.text(`Warranty: ${doc.warranty.name}${len && !doc.warranty.name.toLowerCase().includes(len) ? ` (${len})` : ''}`, left, y);
    if (doc.warranty.terms) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
      pdf.setTextColor(...GREY);
      for (const line of pdf.splitTextToSize(doc.warranty.terms, right - left) as string[]) {
        y += 5;
        if (y > 280) {
          pdf.addPage();
          y = 20;
        }
        pdf.text(line, left, y);
      }
    }
  }

  y += 8;
  if (y > 265) {
    pdf.addPage();
    y = 20;
  }
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.setTextColor(...NAVY);
  pdf.text(`Prices are valid for ${PRICE_LIST_VALID_DAYS} days from the date of this price list (until ${dateText(doc.validUntil)}).`, left, y);
  y += 6;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(...GREY);
  pdf.text(doc.totals ? 'Prices before GST; GST at the rate shown is added.' : `Price of one battery pack. "Price with GST" includes GST at the rate shown.`, left, y);

  return pdf.output('blob');
}

/** The Genie logo as a data URL for the PDF (null when it cannot be read: the PDF then writes "Genie"). */
export async function loadLogo(url: string): Promise<string | null> {
  try {
    const blob = await (await fetch(url)).blob();
    return await new Promise((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(typeof r.result === 'string' ? r.result : null);
      r.onerror = () => resolve(null);
      r.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}
