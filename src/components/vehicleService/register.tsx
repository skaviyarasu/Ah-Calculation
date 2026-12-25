import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import type { JobCard, RegistrationType, ServiceType, Unit, UnitDraft, UnitKind, Vehicle, VehicleDraft, VehicleModel, VehicleServiceApi } from '../../lib/vehicleService/index.ts';
import { matchModel, pickableModels } from '../../lib/vehicleService/index.ts';
import {
  UNIT_KINDS,
  UNIT_KIND_LABEL,
  normalizeNumber,
  normalizeTag,
  tagFromScan,
  tagProblem,
  unitLabel,
  stickerBaseUrl,
  unitQrUrl,
  vehicleNumber,
} from '../../lib/vehicleService/index.ts';
import { ErrorBox, Field, LinkButton, StatusPill, errorText, field, formatDateTime } from './ui.tsx';

// ---------------------------------------------------------------------------------------
// Stickers: QR (app address + ?unit=TAG) and the tag, for a thermal label printer.

const LABEL_SIZE_KEY = 'vs.stickerSize';
interface LabelSize {
  width: number;
  height: number;
}
const DEFAULT_LABEL: LabelSize = { width: 50, height: 25 };

/** Label size in mm, remembered per device (each desk has its own printer). */
export function loadLabelSize(): LabelSize {
  try {
    const v = JSON.parse(localStorage.getItem(LABEL_SIZE_KEY) ?? 'null');
    if (v && v.width >= 20 && v.height >= 15) return { width: Number(v.width), height: Number(v.height) };
  } catch {
    /* default */
  }
  return DEFAULT_LABEL;
}
const saveLabelSize = (size: LabelSize) => localStorage.setItem(LABEL_SIZE_KEY, JSON.stringify(size));

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Opens the print dialog with one sticker for the unit (in a hidden frame). */
export async function printSticker(unit: Unit, size: LabelSize = loadLabelSize()): Promise<void> {
  const qrMm = Math.max(10, size.height - 3);
  const qr = await QRCode.toDataURL(unitQrUrl(unit.tag_no, stickerBaseUrl(import.meta.env.VITE_STICKER_BASE_URL, window.location.origin)), { margin: 0, errorCorrectionLevel: 'M', width: 400 });
  const line = [UNIT_KIND_LABEL[unit.kind], unit.description].filter(Boolean).join(' · ');
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(unit.tag_no)}</title><style>
    @page { size: ${size.width}mm ${size.height}mm; margin: 0; }
    html, body { margin: 0; padding: 0; }
    .label { width: ${size.width}mm; height: ${size.height}mm; box-sizing: border-box; padding: 1.5mm; display: flex; gap: 1.5mm; align-items: center; font-family: Arial, sans-serif; overflow: hidden; }
    .label img { width: ${qrMm}mm; height: ${qrMm}mm; flex: none; }
    .text { min-width: 0; display: flex; flex-direction: column; gap: 0.8mm; }
    .tag { font-size: ${Math.min(14, size.height / 2.4).toFixed(1)}pt; font-weight: 700; letter-spacing: 0.3pt; white-space: nowrap; }
    .line { font-size: 6.5pt; line-height: 1.15; max-height: 2.4em; overflow: hidden; }
  </style></head><body><div class="label"><img src="${qr}" alt=""><div class="text"><div class="tag">${escapeHtml(unit.tag_no)}</div><div class="line">${escapeHtml(line)}</div></div></div></body></html>`;
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(html);
  doc.close();
  await new Promise<void>((resolve) => {
    const img = doc.querySelector('img');
    if (!img || img.complete) resolve();
    else img.onload = () => resolve();
  });
  frame.contentWindow!.focus();
  frame.contentWindow!.print();
  setTimeout(() => frame.remove(), 60000);
}

/** "Print sticker" with the label size; records that the sticker was printed. */
export function StickerButton({ unit, api, onPrinted, primary }: { unit: Unit; api: VehicleServiceApi; onPrinted?: () => void; primary?: boolean }) {
  const [size, setSize] = useState(loadLabelSize);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const print = async () => {
    setError(null);
    try {
      saveLabelSize(size);
      await printSticker(unit, size);
      if (!unit.label_printed_at) await api.markStickerPrinted(unit.id);
      onPrinted?.();
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" className={primary ? 'genie-btn-primary' : 'genie-btn-secondary'} onClick={print}>
        {unit.label_printed_at ? 'Reprint sticker' : 'Print sticker'}
      </button>
      <LinkButton onClick={() => setOpen(!open)}>
        Label {size.width} × {size.height} mm
      </LinkButton>
      {open && (
        <span className="inline-flex items-center gap-1 text-sm">
          <input className={`${field} w-20`} type="number" min={20} max={150} aria-label="Label width (mm)" value={size.width} onChange={(e) => setSize({ ...size, width: Number(e.target.value) })} />
          ×
          <input className={`${field} w-20`} type="number" min={15} max={150} aria-label="Label height (mm)" value={size.height} onChange={(e) => setSize({ ...size, height: Number(e.target.value) })} />
          mm
        </span>
      )}
      <ErrorBox message={error} />
    </span>
  );
}

// ---------------------------------------------------------------------------------------
// Scanning a sticker with the camera.

export function ScanDialog({ onTag, onClose }: { onTag: (tag: string) => void; onClose: () => void }) {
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
          const tag = tagFromScan(result.getText());
          if (!tag) return setError('This QR code is not a unit sticker.');
          done = true;
          controls.stop();
          onTag(tag);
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
  }, [onTag]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4" role="dialog" aria-label="Scan sticker">
      <div className="genie-card w-full max-w-md">
        <h3 className="genie-card-title">Scan the unit sticker</h3>
        <video ref={video} className="aspect-square w-full rounded-genie-md bg-black object-cover" muted playsInline />
        <ErrorBox message={error} />
        <button type="button" className="genie-btn-secondary self-start" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------
// Pickers on "New job card".

export type VehicleChoice = { vehicle: Vehicle } | { draft: VehicleDraft };
export type UnitChoice = { unit: Unit } | { draft: UnitDraft };

/** Find a vehicle by registration / chassis number, or describe a new one (created with the job card). */
export function VehiclePicker({
  api,
  value,
  onChange,
  required,
}: {
  api: VehicleServiceApi;
  value: VehicleChoice | null;
  onChange: (v: VehicleChoice | null) => void;
  required: boolean;
}) {
  const [type, setType] = useState<RegistrationType>('registered');
  const [number, setNumber] = useState('');
  const [chassis, setChassis] = useState('');
  const [makeModel, setMakeModel] = useState('');
  const [history, setHistory] = useState<JobCard[]>([]);
  const [error, setError] = useState<string | null>(null);
  const found = value && 'vehicle' in value ? value.vehicle : null;

  // Debounced lookup by number; the new-vehicle draft below follows every keystroke.
  const n = normalizeNumber(number);
  const [lookup, setLookup] = useState<{ key: string; vehicle: Vehicle | null } | null>(null);
  const key = `${type}:${n ?? ''}`;
  useEffect(() => {
    if (!n) return setLookup(null);
    let live = true;
    const t = setTimeout(async () => {
      try {
        setError(null);
        const v = await api.findVehicle(type, n);
        if (!live) return;
        setLookup({ key, vehicle: v });
        setHistory(v ? await api.jobCardsFor({ vehicleId: v.id }) : []);
      } catch (e) {
        if (live) setError(errorText(e));
      }
    }, 350);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [api, type, n, key]);

  useEffect(() => {
    if (!n || lookup?.key !== key) return onChange(null);
    if (lookup.vehicle) return onChange({ vehicle: lookup.vehicle });
    onChange({
      draft: {
        registration_type: type,
        reg_no: type === 'registered' ? n : null,
        chassis_no: type === 'registered' ? normalizeNumber(chassis) : n,
        make_model: makeModel.trim() || null,
      },
    });
    // onChange is a state setter from the parent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lookup, key, n, type, chassis, makeModel]);

  return (
    <fieldset className="flex flex-col gap-2 rounded-genie-md border border-genie-border p-3">
      <legend className="px-1 text-sm font-medium text-genie-text">Vehicle{required ? ' *' : ' (optional)'}</legend>
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex gap-3 pb-2 text-sm" role="radiogroup" aria-label="Registration">
          {(['registered', 'unregistered'] as RegistrationType[]).map((t) => (
            <label key={t} className="flex items-center gap-1">
              <input type="radio" name="vs-registration" checked={type === t} onChange={() => setType(t)} />
              {t === 'registered' ? 'Registered' : 'Not registered'}
            </label>
          ))}
        </div>
        <Field label={type === 'registered' ? 'RTO registration no.' : 'Chassis no.'}>
          <input className={field} value={number} onChange={(e) => setNumber(e.target.value.toUpperCase())} placeholder={type === 'registered' ? 'TN 01 AB 1234' : 'MB1234567890'} />
        </Field>
        {!found && normalizeNumber(number) && (
          <>
            {type === 'registered' && (
              <Field label="Chassis no. (optional)">
                <input className={field} value={chassis} onChange={(e) => setChassis(e.target.value.toUpperCase())} />
              </Field>
            )}
            <MakeModelField api={api} value={makeModel} onChange={setMakeModel} />
          </>
        )}
      </div>
      {found ? (
        <p className="text-sm text-genie-text">
          <span className="genie-pill border-genie-success-border bg-genie-success-bg text-genie-success-fg">Known vehicle</span> {vehicleNumber(found)}
          {found.make_model ? ` · ${found.make_model}` : ''} · {history.length === 0 ? 'no earlier job cards' : `${history.length} earlier job card${history.length > 1 ? 's' : ''}`}
        </p>
      ) : (
        normalizeNumber(number) && <p className="text-xs text-genie-text-secondary">New vehicle: it is added to the register with the job card.</p>
      )}
      {found && history.length > 0 && <HistoryList cards={history} compact />}
      <ErrorBox message={error} />
    </fieldset>
  );
}

/** Find a unit by sticker (scan / tag) or manufacturer serial, or describe a new one. */
export function UnitPicker({
  api,
  value,
  onChange,
  required,
  serviceType,
  defaultKind,
}: {
  api: VehicleServiceApi;
  value: UnitChoice | null;
  onChange: (v: UnitChoice | null) => void;
  required: boolean;
  serviceType: ServiceType | null;
  defaultKind: UnitKind;
}) {
  const [term, setTerm] = useState('');
  const [matches, setMatches] = useState<Unit[]>([]);
  const [scanning, setScanning] = useState(false);
  const [history, setHistory] = useState<JobCard[]>([]);
  const [error, setError] = useState<string | null>(null);
  const chosen = value && 'unit' in value ? value.unit : null;
  const draft = value && 'draft' in value ? value.draft : null;

  useEffect(() => {
    if (!term.trim() || chosen) return setMatches([]);
    const t = setTimeout(async () => {
      try {
        setMatches(await api.findUnits(term));
      } catch (e) {
        setError(errorText(e));
      }
    }, 300);
    return () => clearTimeout(t);
  }, [api, term, chosen]);

  // Earlier job cards of the chosen unit (also when it comes from the unit page).
  useEffect(() => {
    if (!chosen) return setHistory([]);
    let live = true;
    api.jobCardsFor({ unitId: chosen.id }).then(
      (cards) => live && setHistory(cards),
      (e) => live && setError(errorText(e)),
    );
    return () => {
      live = false;
    };
  }, [api, chosen?.id]);

  const pick = (unit: Unit) => {
    onChange({ unit });
    setMatches([]);
  };
  const fromScan = async (tag: string) => {
    setScanning(false);
    setTerm(tag);
    const unit = await api.getUnitByTag(tag).catch((e) => (setError(errorText(e)), null));
    if (unit) pick(unit);
    else onChange({ draft: { kind: defaultKind, manufacturer_serial: null, description: null, tag_no: tag } });
  };
  const setDraft = (d: Partial<UnitDraft>) => draft && onChange({ draft: { ...draft, ...d } });

  return (
    <fieldset className="flex flex-col gap-2 rounded-genie-md border border-genie-border p-3">
      <legend className="px-1 text-sm font-medium text-genie-text">
        Unit{serviceType ? ` for ${serviceType.name.toLowerCase()}` : ''}
        {required ? ' *' : ' (optional)'}
      </legend>
      {chosen ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-genie-text">
            <span className="genie-pill border-genie-success-border bg-genie-success-bg text-genie-success-fg">Known unit</span> {unitLabel(chosen)}
            {chosen.manufacturer_serial ? ` · serial ${chosen.manufacturer_serial}` : ''} ·{' '}
            {history.length === 0 ? 'no earlier job cards' : `${history.length} earlier job card${history.length > 1 ? 's' : ''}`}{' '}
            <LinkButton
              onClick={() => {
                onChange(null);
                setTerm('');
              }}
            >
              Change
            </LinkButton>
          </p>
          {history.length > 0 && <HistoryList cards={history} compact />}
        </div>
      ) : draft ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-end gap-4">
            <Field label="Kind" className="basis-40">
              <select className={field} value={draft.kind} onChange={(e) => setDraft({ kind: e.target.value as UnitKind })}>
                {UNIT_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {UNIT_KIND_LABEL[k]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Description">
              <input className={field} value={draft.description ?? ''} onChange={(e) => setDraft({ description: e.target.value })} placeholder="e.g. 60V 30Ah pack" />
            </Field>
            <Field label="Manufacturer serial (if any)">
              <input className={field} value={draft.manufacturer_serial ?? ''} onChange={(e) => setDraft({ manufacturer_serial: e.target.value.toUpperCase() })} />
            </Field>
          </div>
          <div className="flex flex-wrap items-end gap-4 text-sm">
            <label className="flex items-center gap-1 pb-2">
              <input type="radio" name="vs-sticker" checked={draft.tag_no == null} onChange={() => setDraft({ tag_no: null })} />
              New sticker from the app (print it after creating the job card)
            </label>
            <label className="flex items-center gap-1 pb-2">
              <input type="radio" name="vs-sticker" checked={draft.tag_no != null} onChange={() => setDraft({ tag_no: '' })} />
              Pre-printed sticker
            </label>
            {draft.tag_no != null && (
              <Field label="Number on the sticker" className="basis-48">
                <input className={field} value={draft.tag_no} onChange={(e) => setDraft({ tag_no: e.target.value.toUpperCase() })} />
              </Field>
            )}
          </div>
          <LinkButton onClick={() => onChange(null)}>Cancel new unit</LinkButton>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Sticker tag or manufacturer serial" className="min-w-[240px] flex-1">
              <input className={field} value={term} onChange={(e) => setTerm(e.target.value)} placeholder="U-000123" />
            </Field>
            <button type="button" className="genie-btn-secondary" onClick={() => setScanning(true)}>
              Scan sticker
            </button>
            <button type="button" className="genie-btn-secondary" onClick={() => onChange({ draft: { kind: defaultKind, manufacturer_serial: null, description: null, tag_no: null } })}>
              New unit
            </button>
          </div>
          {matches.length > 0 ? (
            <ul className="flex flex-col divide-y divide-genie-border rounded-genie-md border border-genie-border text-sm">
              {matches.map((u) => (
                <li key={u.id}>
                  <button type="button" className="w-full px-3 py-2 text-left hover:bg-genie-muted" onClick={() => pick(u)}>
                    {unitLabel(u)}
                    {u.manufacturer_serial ? <span className="text-genie-text-secondary"> · serial {u.manufacturer_serial}</span> : null}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            term.trim() && <p className="text-xs text-genie-text-secondary">No unit with this tag or serial yet. Use “New unit” to register it.</p>
          )}
        </div>
      )}
      {scanning && <ScanDialog onTag={fromScan} onClose={() => setScanning(false)} />}
      <ErrorBox message={error} />
    </fieldset>
  );
}

/** Why the vehicle / unit choices are not complete (null = fine). */
export function registerChoiceProblem(serviceType: ServiceType | null, vehicle: VehicleChoice | null, unit: UnitChoice | null): string | null {
  if (serviceType?.needs_vehicle && !vehicle) return 'Enter the vehicle registration or chassis number.';
  if (serviceType?.needs_serial && !unit) return 'Scan or find the unit, or add it with “New unit”.';
  if (unit && 'draft' in unit && unit.draft.tag_no != null) return tagProblem(unit.draft.tag_no);
  return null;
}

/**
 * Creates the new vehicle / unit (if any) and returns the records for the job card. The caller keeps
 * them as the chosen vehicle / unit, so a retry after a failed job card does not add them twice.
 */
export async function saveRegisterChoices(api: VehicleServiceApi, vehicle: VehicleChoice | null, unit: UnitChoice | null): Promise<{ vehicle: Vehicle | null; unit: Unit | null }> {
  const v = vehicle ? ('vehicle' in vehicle ? vehicle.vehicle : await api.saveVehicle(vehicle.draft)) : null;
  let u: Unit | null = null;
  if (unit) {
    if ('unit' in unit) u = unit.unit;
    else {
      const d = unit.draft;
      u = await api.saveUnit({ ...d, tag_no: d.tag_no == null ? null : normalizeTag(d.tag_no), vehicle_id: d.vehicle_id ?? v?.id ?? null });
    }
  }
  return { vehicle: v, unit: u };
}

// ---------------------------------------------------------------------------------------
// History and the unit page.

export function HistoryList({ cards, compact, onOpen, exclude }: { cards: JobCard[]; compact?: boolean; onOpen?: (id: string) => void; exclude?: string }) {
  const shown = cards.filter((c) => c.id !== exclude);
  if (shown.length === 0) return <p className="text-sm text-genie-text-secondary">No other job cards.</p>;
  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full text-left text-sm">
        <tbody>
          {shown.slice(0, compact ? 5 : 100).map((c) => (
            <tr key={c.id} className={`border-t border-genie-border ${onOpen ? 'cursor-pointer hover:bg-genie-muted' : ''}`} onClick={onOpen ? () => onOpen(c.id) : undefined}>
              <td className="whitespace-nowrap py-1.5 pr-4 font-medium">{c.job_card_no}</td>
              <td className="whitespace-nowrap py-1.5 pr-4">{formatDateTime(c.received_at)}</td>
              <td className="py-1.5 pr-4">{c.customer_name}</td>
              <td className="py-1.5 pr-4 text-genie-text-secondary">{c.unit && c.vehicle ? `${c.unit.tag_no} · ${vehicleNumber(c.vehicle)}` : c.unit ? c.unit.tag_no : c.vehicle ? vehicleNumber(c.vehicle) : ''}</td>
              <td className="py-1.5">
                <StatusPill status={c.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A unit (opened from a scanned sticker or a job card): details, sticker and all its job cards. */
export function UnitPage({
  api,
  tag,
  canEdit,
  onBack,
  onOpenCard,
  onNewCard,
}: {
  api: VehicleServiceApi;
  tag: string;
  canEdit: boolean;
  onBack: () => void;
  onOpenCard: (id: string) => void;
  onNewCard?: (unit: Unit) => void;
}) {
  const [unit, setUnit] = useState<Unit | null | undefined>(undefined);
  const [cards, setCards] = useState<JobCard[]>([]);
  const [edit, setEdit] = useState<Unit | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = async () => {
    try {
      const u = await api.getUnitByTag(tag);
      setUnit(u);
      setCards(u ? await api.jobCardsFor({ unitId: u.id }) : []);
    } catch (e) {
      setError(errorText(e));
    }
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, tag]);
  const vehicle = cards.find((c) => c.vehicle && c.vehicle.id === unit?.vehicle_id)?.vehicle ?? null;

  return (
    <div className="flex flex-col gap-6">
      <section className="genie-card">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="genie-btn-secondary" onClick={onBack}>
            ← Job cards
          </button>
          <h3 className="genie-card-title">Unit {normalizeTag(tag)}</h3>
          {unit && canEdit && onNewCard && (
            <button type="button" className="genie-btn-primary ml-auto" onClick={() => onNewCard(unit)}>
              New job card for this unit
            </button>
          )}
        </div>
        <ErrorBox message={error} />
        {unit === undefined ? (
          <p className="text-sm text-genie-text-secondary">Loading…</p>
        ) : unit === null ? (
          <p className="text-sm text-genie-text-secondary">No unit has the tag {normalizeTag(tag)}. If this is a new pre-printed sticker, register the unit with “New unit” on a new job card.</p>
        ) : edit ? (
          <UnitEditor
            unit={edit}
            onChange={setEdit}
            onCancel={() => setEdit(null)}
            onSave={async () => {
              try {
                await api.saveUnit({ id: edit.id, kind: edit.kind, description: edit.description, manufacturer_serial: edit.manufacturer_serial, notes: edit.notes });
                setEdit(null);
                load();
              } catch (e) {
                setError(errorText(e));
              }
            }}
          />
        ) : (
          <>
            <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-sm">
              <dt className="text-genie-text-secondary">Kind</dt>
              <dd>{UNIT_KIND_LABEL[unit.kind]}</dd>
              <dt className="text-genie-text-secondary">Description</dt>
              <dd>{unit.description ?? '—'}</dd>
              <dt className="text-genie-text-secondary">Manufacturer serial</dt>
              <dd>{unit.manufacturer_serial ?? '—'}</dd>
              <dt className="text-genie-text-secondary">Vehicle</dt>
              <dd>{vehicle ? `${vehicleNumber(vehicle)}${vehicle.make_model ? ` · ${vehicle.make_model}` : ''}` : '—'}</dd>
              <dt className="text-genie-text-secondary">Notes</dt>
              <dd>{unit.notes ?? '—'}</dd>
            </dl>
            <div className="flex flex-wrap items-center gap-3">
              <StickerButton unit={unit} api={api} onPrinted={load} primary={!unit.label_printed_at} />
              {canEdit && <LinkButton onClick={() => setEdit(unit)}>Edit unit</LinkButton>}
            </div>
          </>
        )}
      </section>
      {unit && (
        <section className="genie-card">
          <h3 className="genie-card-title">Job cards of this unit</h3>
          <HistoryList cards={cards} onOpen={onOpenCard} />
        </section>
      )}
    </div>
  );
}

export function UnitEditor({ unit, onChange, onSave, onCancel }: { unit: Unit; onChange: (u: Unit) => void; onSave: () => void; onCancel: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-4">
        <Field label="Kind" className="basis-40">
          <select className={field} value={unit.kind} onChange={(e) => onChange({ ...unit, kind: e.target.value as UnitKind })}>
            {UNIT_KINDS.map((k) => (
              <option key={k} value={k}>
                {UNIT_KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Description">
          <input className={field} value={unit.description ?? ''} onChange={(e) => onChange({ ...unit, description: e.target.value })} />
        </Field>
        <Field label="Manufacturer serial">
          <input className={field} value={unit.manufacturer_serial ?? ''} onChange={(e) => onChange({ ...unit, manufacturer_serial: e.target.value.toUpperCase() })} />
        </Field>
        <Field label="Notes" className="basis-full">
          <input className={field} value={unit.notes ?? ''} onChange={(e) => onChange({ ...unit, notes: e.target.value })} />
        </Field>
      </div>
      <div className="flex gap-3">
        <button type="button" className="genie-btn-primary" onClick={onSave}>
          Save unit
        </button>
        <button type="button" className="genie-btn-secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

export function VehicleEditor({ api, vehicle, onChange, onSave, onCancel }: { api: VehicleServiceApi; vehicle: Vehicle; onChange: (v: Vehicle) => void; onSave: () => void; onCancel: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-4">
        <Field label="Registration" className="basis-44">
          <select className={field} value={vehicle.registration_type} onChange={(e) => onChange({ ...vehicle, registration_type: e.target.value as RegistrationType })}>
            <option value="registered">Registered</option>
            <option value="unregistered">Not registered</option>
          </select>
        </Field>
        {vehicle.registration_type === 'registered' && (
          <Field label="RTO registration no.">
            <input className={field} value={vehicle.reg_no ?? ''} onChange={(e) => onChange({ ...vehicle, reg_no: e.target.value.toUpperCase() })} />
          </Field>
        )}
        <Field label={vehicle.registration_type === 'registered' ? 'Chassis no. (optional)' : 'Chassis no.'}>
          <input className={field} value={vehicle.chassis_no ?? ''} onChange={(e) => onChange({ ...vehicle, chassis_no: e.target.value.toUpperCase() })} />
        </Field>
        <MakeModelField api={api} value={vehicle.make_model ?? ''} onChange={(v) => onChange({ ...vehicle, make_model: v })} />
      </div>
      <div className="flex gap-3">
        <button type="button" className="genie-btn-primary" onClick={onSave}>
          Save vehicle
        </button>
        <button type="button" className="genie-btn-secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

const OTHER = '__other';

/**
 * KAN-239: make / model picked from the list kept in Service set-up, or typed under "Other" when it is not in the
 * list yet. The value stays plain text. With no list (none kept yet, or it cannot load) it is a plain text box.
 */
export function MakeModelField({ api, value, onChange }: { api: VehicleServiceApi; value: string; onChange: (v: string) => void }) {
  const [models, setModels] = useState<VehicleModel[] | null>(null);
  const [other, setOther] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    api
      .listVehicleModels(true)
      .then((m) => live && setModels(m))
      .catch(() => live && setModels([]));
    return () => {
      live = false;
    };
  }, [api]);
  const match = models ? matchModel(value, models) : null;
  const options = models ? pickableModels(models, value) : [];
  // A saved text not in the list opens on "Other" with that text.
  const typing = other ?? Boolean(value.trim() && !match);
  if (!models || options.length === 0) {
    return (
      <Field label="Make / model">
        <input className={field} value={value} onChange={(e) => onChange(e.target.value)} />
      </Field>
    );
  }
  return (
    <>
      <Field label="Make / model">
        <select
          className={field}
          value={typing ? OTHER : (match?.id ?? '')}
          onChange={(e) => {
            const v = e.target.value;
            if (v === OTHER) {
              setOther(true);
              if (match) onChange('');
              return;
            }
            setOther(false);
            onChange(options.find((m) => m.id === v)?.name ?? '');
          }}
        >
          <option value="">— Choose —</option>
          {options.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
              {m.active ? '' : ' (retired)'}
            </option>
          ))}
          <option value={OTHER}>Other (type it)</option>
        </select>
      </Field>
      {typing && (
        <Field label="Other make / model">
          <input className={field} value={value} onChange={(e) => onChange(e.target.value)} placeholder="Not in the list yet" />
        </Field>
      )}
    </>
  );
}
