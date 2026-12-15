/**
 * KAN-141: the price list PDF for one lead (A4, one page for up to about 30 models, more pages after).
 * jsPDF is loaded only when a price list is made, so it stays out of the app's first download.
 */
import type { PriceListLine } from './index.ts';
import { dateText, packLabel, rs } from './index.ts';
import { whText } from '../priceCalculator/index.ts';

export interface PriceListDoc {
  lead: { name: string; phone: string; location: string | null; company?: string | null };
  preparedBy: string;
  date: Date;
  lines: PriceListLine[];
}

const NAVY: [number, number, number] = [0, 0, 128];
const GREY: [number, number, number] = [90, 90, 100];

/** The price list as a PDF file (Blob). */
export async function priceListPdf(doc: PriceListDoc): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  const left = 15;
  const right = 195;
  let y = 20;

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(20);
  pdf.setTextColor(...NAVY);
  pdf.text('Genie', left, y);
  pdf.setFontSize(14);
  pdf.text('Battery price list', right, y, { align: 'right' });
  y += 4;
  pdf.setDrawColor(...NAVY);
  pdf.setLineWidth(0.6);
  pdf.line(left, y, right, y);

  y += 9;
  pdf.setTextColor(0, 0, 0);
  pdf.setFontSize(10);
  const pair = (label: string, value: string, x: number, at: number) => {
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(...GREY);
    pdf.text(label, x, at);
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(0, 0, 0);
    pdf.text(value, x + 24, at, { maxWidth: 70 });
  };
  pair('For', doc.lead.name, left, y);
  pair('Date', dateText(doc.date), 110, y);
  if (doc.lead.company) {
    y += 6;
    pair('Company', doc.lead.company, left, y);
  }
  y += 6;
  pair('Phone', doc.lead.phone, left, y);
  pair('Prepared by', doc.preparedBy || '-', 110, y);
  if (doc.lead.location) {
    y += 6;
    pair('Location', doc.lead.location, left, y);
  }

  // Table: Battery | Wh | Price before GST | GST | Price with GST
  const cols = [
    { title: 'Battery', x: left + 2, align: 'left' as const },
    { title: 'Wh', x: 74, align: 'right' as const },
    { title: 'Price before GST', x: 112, align: 'right' as const },
    { title: 'GST', x: 153, align: 'right' as const },
    { title: 'Price with GST', x: right - 2, align: 'right' as const },
  ];
  const header = (at: number) => {
    pdf.setFillColor(...NAVY);
    pdf.rect(left, at - 5.5, right - left, 8, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.setTextColor(255, 255, 255);
    for (const c of cols) pdf.text(c.title, c.x, at, { align: c.align });
    pdf.setTextColor(0, 0, 0);
  };
  y += 12;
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
    pdf.setFontSize(10);
    const cells = [packLabel(l.pack), whText(l.wh), rs(l.price), `${rs(l.gst)} (${l.gstPct}%)`, rs(l.withGst)];
    cells.forEach((text, k) => {
      if (k === 4) pdf.setFont('helvetica', 'bold');
      pdf.text(text, cols[k].x, y, { align: cols[k].align });
    });
  }
  y += 4;
  pdf.setDrawColor(200, 200, 210);
  pdf.setLineWidth(0.2);
  pdf.line(left, y, right, y);

  y += 8;
  if (y > 270) {
    pdf.addPage();
    y = 20;
  }
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(...GREY);
  pdf.text(
    [`Price of one battery pack. "Price with GST" includes GST at the rate shown.`, `Prices as on ${dateText(doc.date)}; they may change.`],
    left,
    y
  );

  return pdf.output('blob');
}
