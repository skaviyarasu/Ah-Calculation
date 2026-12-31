import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import type { Outlook, Pack, PackModel, Stage, StageLog, WorkOrder, WorkOrderLine } from '../../lib/production/index.ts';
import { OUTLOOK_LABEL, modelLabel, packNumberFromScan } from '../../lib/production/index.ts';
import type { PlanningData } from '../../lib/materials/index.ts';
import type { ShopCalendar } from '../../lib/vehicleService/types.ts';
import { ErrorBox, errorText } from '../vehicleService/ui.tsx';
import { loadLabelSize } from '../vehicleService/register.tsx';

/** KAN-231: what the production screens load in one go. */
export interface LineData {
  stages: Stage[];
  workOrders: WorkOrder[];
  lines: WorkOrderLine[];
  packs: Pack[];
  logs: StageLog[];
  /** user id -> name of the people who started or finished stages. */
  names: Record<string, string>;
  models: PackModel[];
  calendars: ShopCalendar[];
}

export interface WorkOrderArgs {
  kind: 'customer' | 'stock';
  customer_name: string;
  customer_phone: string;
  promised_on: string;
  note: string;
  lines: { pack_model_id: string; quantity: number }[];
}

export interface ProductionApi {
  loadLine(): Promise<LineData>;
  startStage(packId: string): Promise<void>;
  finishStage(packId: string, note: string): Promise<void>;
  failAgeing(packId: string, reason: string): Promise<void>;
  /** planner or admin: work order requests, materials and recipes for the material check */
  loadPlanning(): Promise<PlanningData>;
  /** checked against the materials; a reason is needed when they are short. Returns the work order id. */
  createWorkOrder(args: WorkOrderArgs, shortReason: string): Promise<string>;
  /** kept as a request until the material is there */
  keepWorkOrderWaiting(args: WorkOrderArgs): Promise<void>;
  releaseRequest(id: string, promisedOn: string, shortReason: string): Promise<string>;
  cancelRequest(id: string, reason: string): Promise<void>;
  updateWorkOrder(id: string, args: { customer_name: string; customer_phone: string; promised_on: string; note: string }): Promise<void>;
  cancelWorkOrder(id: string, reason: string): Promise<void>;
  correctLog(logId: string, startedAt: string, endedAt: string | null): Promise<void>;
  saveStage(stageId: string, budgetMinutes: number | null, parallel: number): Promise<void>;
}

const OUTLOOK_TONE: Record<Outlook, string> = {
  on_track: 'border-genie-success-border bg-genie-success-bg text-genie-success-fg',
  due_today: 'border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg',
  late: 'border-[rgba(211,47,47,0.4)] bg-[#fdecec] text-genie-danger-fg',
  no_times: 'border-genie-border bg-genie-muted text-genie-text-secondary',
  done_on_time: 'border-genie-success-border bg-genie-success-bg text-genie-success-fg',
  done_late: 'border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg',
  cancelled: 'border-genie-border bg-genie-muted text-genie-text-secondary',
};

export function OutlookPill({ outlook }: { outlook: Outlook }) {
  return <span className={`genie-pill ${OUTLOOK_TONE[outlook]}`}>{OUTLOOK_LABEL[outlook]}</span>;
}

/** Amber once a running pack passes its stage budget, red at one and a half times (BR-MFG-007). */
export function timeTone(minutes: number, budget: number | null): string {
  if (!budget) return 'text-genie-text-secondary';
  if (minutes > budget * 1.5) return 'font-semibold text-genie-danger-fg';
  if (minutes > budget) return 'font-semibold text-genie-warning-fg';
  return 'text-genie-text-secondary';
}

export const showDate = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
export const showInstant = (ms: number) => new Date(ms).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** Who the work order is for: the customer, or "Stock". */
export const orderLabel = (o: WorkOrder | undefined) => (!o ? '' : o.kind === 'stock' ? 'Stock' : o.customer_name ?? 'Customer');

/** One small label per pack with its QR (the pack number), on the label printer the unit stickers use. */
export async function printPackLabels(packs: Pack[], order: WorkOrder, lines: WorkOrderLine[]): Promise<void> {
  const size = loadLabelSize();
  const qrMm = Math.max(10, size.height - 3);
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const labels = await Promise.all(
    packs.map(async (p) => {
      const qr = await QRCode.toDataURL(p.number, { margin: 0, errorCorrectionLevel: 'M', width: 400 });
      const line = lines.find((l) => l.id === p.line_id);
      const text = [line ? modelLabel(line) : '', orderLabel(order), `Due ${order.promised_on}`].filter(Boolean).join(' · ');
      return `<div class="label"><img src="${qr}" alt=""><div class="text"><div class="tag">${esc(p.number)}</div><div class="line">${esc(text)}</div></div></div>`;
    }),
  );
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(order.number)}</title><style>
    @page { size: ${size.width}mm ${size.height}mm; margin: 0; }
    html, body { margin: 0; padding: 0; }
    .label { width: ${size.width}mm; height: ${size.height}mm; box-sizing: border-box; padding: 1.5mm; display: flex; gap: 1.5mm; align-items: center; font-family: Arial, sans-serif; overflow: hidden; page-break-after: always; }
    .label img { width: ${qrMm}mm; height: ${qrMm}mm; flex: none; }
    .text { min-width: 0; display: flex; flex-direction: column; gap: 0.8mm; }
    .tag { font-size: ${Math.min(11, size.height / 3).toFixed(1)}pt; font-weight: 700; white-space: nowrap; }
    .line { font-size: 6pt; line-height: 1.15; max-height: 3.6em; overflow: hidden; }
  </style></head><body>${labels.join('')}</body></html>`;
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(html);
  doc.close();
  await Promise.all(
    [...doc.querySelectorAll('img')].map((img) => (img.complete ? Promise.resolve() : new Promise<void>((resolve) => (img.onload = () => resolve())))),
  );
  frame.contentWindow!.focus();
  frame.contentWindow!.print();
  setTimeout(() => frame.remove(), 60000);
}

/** Scan a pack's traveller label with the camera; returns the pack number. */
export function ScanPackDialog({ onPack, onClose }: { onPack: (number: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let stop: (() => void) | null = null;
    let done = false;
    (async () => {
      try {
        const { BrowserQRCodeReader } = await import('@zxing/browser');
        const reader = new BrowserQRCodeReader();
        const controls = await reader.decodeFromConstraints({ video: { facingMode: 'environment' } }, video.current!, (result) => {
          if (!result || done) return;
          const number = packNumberFromScan(result.getText());
          if (!number) return setError('This QR code is not a pack label.');
          done = true;
          controls.stop();
          onPack(number);
        });
        stop = () => controls.stop();
        if (done) controls.stop();
      } catch (e) {
        setError(`The camera could not start: ${errorText(e)}`);
      }
    })();
    return () => {
      done = true;
      stop?.();
    };
  }, [onPack]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4" role="dialog" aria-label="Scan pack label">
      <div className="genie-card w-full max-w-md">
        <h3 className="genie-card-title">Scan the pack label</h3>
        <video ref={video} className="aspect-square w-full rounded-genie-md bg-black object-cover" muted playsInline />
        <ErrorBox message={error} />
        <button type="button" className="genie-btn-secondary self-start" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/** A row of tabs (one at a time), as on the expo screen. */
export function Tabs<T extends string>({ label, tabs, value, onPick }: { label: string; tabs: { id: T; label: string; alert?: boolean }[]; value: T; onPick: (t: T) => void }) {
  return (
    <div role="tablist" aria-label={label} className={`grid gap-2 md:max-w-2xl ${tabs.length === 4 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}>
      {tabs.map((x) => (
        <button
          key={x.id}
          type="button"
          role="tab"
          aria-selected={value === x.id}
          className={`${value === x.id ? 'genie-choice-selected' : 'genie-choice'} h-auto min-h-12 w-full min-w-0 px-2 py-1 ${x.alert ? 'text-genie-danger-fg' : ''}`}
          onClick={() => onPick(x.id)}
        >
          {x.label}
        </button>
      ))}
    </div>
  );
}
