/**
 * KAN-127: field service visit (part 1): the site, the carry list, the travel fee and the pick-up,
 * with the customer's signature drawn on the phone. Used on the job card (Details) and on My work.
 */
import React, { useEffect, useRef, useState } from 'react';
import type { CarryItem, JobCard, Signature, VehicleServiceApi } from '../../lib/vehicleService/index.ts';
import { carryProgress, fieldVisitOpen, mapsLink, pickUpError, pickUpSignature, sitePhone } from '../../lib/vehicleService/index.ts';
import { ConfirmButton, ErrorBox, KindNotice, field, formatDateTime } from './ui.tsx';
import VoiceInput from '../VoiceInput.tsx';

type Act = (action: () => Promise<unknown>, done?: string) => Promise<boolean>;

/** Signature drawn with a finger or mouse; reports a PNG data URL, or null when cleared. */
export function SignaturePad({ onChange, disabled, label = 'Customer signature' }: { onChange: (image: string | null) => void; disabled?: boolean; label?: string }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const [signed, setSigned] = useState(false);

  useEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0b1b3f';
  }, []);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvas.current!;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height };
  };
  const start = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    canvas.current!.setPointerCapture(e.pointerId);
    drawing.current = true;
    const p = point(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + 0.1, p.y + 0.1);
    ctx.stroke();
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const p = point(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  };
  const end = () => {
    if (!drawing.current) return;
    drawing.current = false;
    setSigned(true);
    onChange(canvas.current!.toDataURL('image/png'));
  };
  const clear = () => {
    const c = canvas.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    setSigned(false);
    onChange(null);
  };

  return (
    <div className="flex flex-col gap-1">
      <span className="genie-label">{label}</span>
      <canvas
        ref={canvas}
        width={600}
        height={220}
        aria-label={`${label}: sign here with a finger`}
        className="h-[150px] w-full touch-none rounded-genie-md border border-genie-border-strong bg-white"
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onPointerLeave={end}
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-genie-text-secondary">{signed ? 'Signed. Clear to sign again.' : 'Sign inside the box.'}</span>
        <button type="button" className="genie-btn-tap-secondary !w-auto px-5" disabled={disabled || !signed} onClick={clear}>
          Clear
        </button>
      </div>
    </div>
  );
}

/** Where to go and who to call; tap to open maps or call. */
export function SiteBlock({ card }: { card: Pick<JobCard, 'site_address' | 'site_contact'> }) {
  const phone = sitePhone(card.site_contact);
  if (!card.site_address && !card.site_contact) return null;
  return (
    <div className="flex flex-col gap-2">
      {card.site_address && (
        <p className="whitespace-pre-line text-base leading-[1.4] text-genie-text">
          <span className="sr-only">Site address: </span>
          {card.site_address}
        </p>
      )}
      {card.site_contact && <p className="text-sm text-genie-text-secondary">Contact: {card.site_contact}</p>}
      <div className="grid grid-cols-2 gap-2">
        {card.site_address && (
          <a className="genie-btn-tap-secondary text-center" href={mapsLink(card.site_address)} target="_blank" rel="noreferrer">
            Open in maps
          </a>
        )}
        {phone && (
          <a className="genie-btn-tap-secondary text-center" href={`tel:${phone}`}>
            Call
          </a>
        )}
      </div>
    </div>
  );
}

/** The carry list: add, tick as packed, remove. Read-only once the vehicle is picked up or the card is not open. */
export function CarryList({ jobCardId, items, editable, busy, act, api }: { jobCardId: string; items: CarryItem[]; editable: boolean; busy: boolean; act: Act; api: VehicleServiceApi }) {
  const [label, setLabel] = useState('');
  const [qty, setQty] = useState('1');
  const { packed, total } = carryProgress(items);
  const quantity = Number(qty);
  const canAdd = label.trim() !== '' && Number.isInteger(quantity) && quantity > 0;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-semibold text-genie-text">
        Carry list {total > 0 && <span className="font-normal text-genie-text-secondary">· {packed} of {total} packed</span>}
      </p>
      {total === 0 && <p className="text-sm text-genie-text-secondary">{editable ? 'Add the tools and spares to take, then tick each one as you pack it.' : 'Nothing on the carry list.'}</p>}
      <ul className="flex flex-col gap-2">
        {items.map((i) => (
          <li key={i.id} className="flex items-center gap-2 rounded-genie-md border border-genie-border px-3 py-1">
            <label className="flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                className="h-6 w-6 shrink-0 accent-[#000b6d]"
                checked={Boolean(i.packed_at)}
                disabled={!editable || busy}
                onChange={(e) => act(() => api.setCarryItemPacked(i.id, e.target.checked))}
              />
              <span className={`min-w-0 break-words text-base leading-[1.4] ${i.packed_at ? 'text-genie-text-secondary line-through' : 'text-genie-text'}`}>
                {i.label}
                {i.quantity > 1 && ` × ${i.quantity}`}
              </span>
            </label>
            {editable && (
              <button type="button" className="genie-btn-tap-secondary !w-auto shrink-0 px-3" aria-label={`Remove ${i.label}`} disabled={busy} onClick={() => act(() => api.removeCarryItem(i.id))}>
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      {editable && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!canAdd) return;
            if (await act(() => api.addCarryItem(jobCardId, label.trim(), quantity))) {
              setLabel('');
              setQty('1');
            }
          }}
        >
          <label className="flex min-w-0 flex-1 basis-48 flex-col gap-1">
            <span className="genie-label">Tool or spare</span>
            <input className={field} value={label} maxLength={200} disabled={busy} placeholder="e.g. Multimeter" onChange={(e) => setLabel(e.target.value)} />
          </label>
          <label className="flex w-24 flex-col gap-1">
            <span className="genie-label">Quantity</span>
            <input className={field} inputMode="numeric" value={qty} disabled={busy} onChange={(e) => setQty(e.target.value.replace(/[^0-9]/g, ''))} />
          </label>
          <button type="submit" className="genie-btn-tap-secondary !w-auto px-5" disabled={busy || !canAdd}>
            Add
          </button>
        </form>
      )}
    </div>
  );
}

/** Pick up the vehicle: why, and the customer's signature if they are there. */
export function PickUpForm({ card, busy, act, api, onCancel }: { card: Pick<JobCard, 'id' | 'job_card_no'>; busy: boolean; act: Act; api: VehicleServiceApi; onCancel: () => void }) {
  const [reason, setReason] = useState('');
  const [name, setName] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-3 rounded-genie-md border border-genie-border p-3">
      <p className="text-sm text-genie-text-secondary">The vehicle goes to the shop on this same job card; the work continues there.</p>
      <label className="flex flex-col gap-1">
        <span className="genie-label">Why is it picked up? *</span>
        <VoiceInput className={field} voiceLabel="Why is it picked up" autoComplete="off" value={reason} maxLength={500} disabled={busy} placeholder="e.g. Motor needs the shop" onValueChange={setReason} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="genie-label">Customer&apos;s name (if they sign)</span>
        <VoiceInput className={field} voiceLabel="Customer's name" english autoComplete="off" value={name} maxLength={120} disabled={busy} onValueChange={setName} />
      </label>
      <SignaturePad onChange={setImage} disabled={busy} />
      <ErrorBox message={problem} />
      <div className="grid grid-cols-2 gap-2">
        <ConfirmButton
          className="genie-btn-tap-secondary"
          disabled={busy}
          question="Record the pick-up? The carry list closes and shop rules apply from now."
          confirmLabel="Pick up"
          onConfirm={async () => {
            const why = pickUpError(reason, name, image);
            setProblem(why);
            if (why) return;
            if (await act(() => api.pickUpVehicle(card.id, reason.trim(), pickUpSignature(name, image)), `Picked up · ${card.job_card_no}`)) onCancel();
          }}
        >
          Pick up vehicle
        </ConfirmButton>
        <button type="button" className="genie-btn-tap-secondary" disabled={busy} onClick={onCancel}>
          Back
        </button>
      </div>
    </div>
  );
}

/** The recorded pick-up, with the customer's signature. */
function PickedUp({ card, signature }: { card: Pick<JobCard, 'picked_up_at' | 'pick_up_reason'>; signature: Signature | null }) {
  return (
    <div className="flex flex-col gap-2 rounded-genie-md border border-genie-info-border bg-genie-info-bg p-3 text-sm text-genie-info-fg">
      <p className="font-semibold">Picked up to the shop {formatDateTime(card.picked_up_at)}</p>
      {card.pick_up_reason && <p>Why: {card.pick_up_reason}</p>}
      {signature ? (
        <figure className="flex flex-col gap-1">
          <img src={signature.image} alt={`Signature of ${signature.signer_name}`} className="h-20 w-auto max-w-full self-start rounded border border-genie-border bg-white" />
          <figcaption className="text-xs">Signed by {signature.signer_name}</figcaption>
        </figure>
      ) : (
        <p className="text-xs">The customer did not sign.</p>
      )}
    </div>
  );
}

/** Job card, Details tab: the field visit for the service advisor. */
export function FieldVisitPanel({
  card,
  carryItems,
  signatures,
  canManage,
  busy,
  run,
  api,
}: {
  card: JobCard;
  carryItems: CarryItem[];
  signatures: Signature[];
  canManage: boolean;
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<boolean>;
  api: VehicleServiceApi;
}) {
  const [address, setAddress] = useState(card.site_address ?? '');
  const [contact, setContact] = useState(card.site_contact ?? '');
  const [pickingUp, setPickingUp] = useState(false);
  useEffect(() => {
    setAddress(card.site_address ?? '');
    setContact(card.site_contact ?? '');
  }, [card.site_address, card.site_contact]);
  const open = fieldVisitOpen(card);
  const editable = canManage && card.status === 'open';
  const dirty = address !== (card.site_address ?? '') || contact !== (card.site_contact ?? '');
  const act: Act = (action) => run(action);
  return (
    <section className="genie-card">
      <h3 className="genie-card-title">Field visit</h3>
      {!card.site_address && (
        <KindNotice title="No site address yet" next={editable ? 'Next: enter it below, so the technician knows where to go.' : undefined}>
          A field service needs the address of the vehicle.
        </KindNotice>
      )}
      <div className="flex flex-wrap gap-3">
        <label className="flex min-w-0 flex-1 basis-72 flex-col gap-1">
          <span className="genie-label">Site address *</span>
          <textarea className={`${field} h-auto min-h-12 py-2`} rows={2} value={address} maxLength={500} disabled={!editable || busy} onChange={(e) => setAddress(e.target.value)} />
        </label>
        <label className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
          <span className="genie-label">Site contact (name and phone)</span>
          <input className={field} value={contact} maxLength={200} disabled={!editable || busy} onChange={(e) => setContact(e.target.value)} />
        </label>
      </div>
      {editable && dirty && (
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className="genie-btn-secondary"
            disabled={busy || !address.trim()}
            onClick={() => run(() => api.updateJobCard(card.id, { site_address: address.trim(), site_contact: contact.trim() || null }))}
          >
            Save site
          </button>
          <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => { setAddress(card.site_address ?? ''); setContact(card.site_contact ?? ''); }}>
            Undo changes
          </button>
        </div>
      )}
      <CarryList jobCardId={card.id} items={carryItems} editable={editable && open} busy={busy} act={act} api={api} />
      {card.picked_up_at ? (
        <PickedUp card={card} signature={signatures.find((s) => s.purpose === 'pick_up') ?? null} />
      ) : (
        editable &&
        open &&
        (pickingUp ? (
          <PickUpForm card={card} busy={busy} act={act} api={api} onCancel={() => setPickingUp(false)} />
        ) : (
          <div>
            <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => setPickingUp(true)}>
              Pick up vehicle…
            </button>
          </div>
        ))
      )}
    </section>
  );
}

/** My work: the field visit of one of my job cards, before and during the visit. */
export function FieldVisitTile({ card, carryItems, canAct, busy, act, api }: { card: JobCard; carryItems: CarryItem[]; canAct: boolean; busy: boolean; act: Act; api: VehicleServiceApi }) {
  const [pickingUp, setPickingUp] = useState(false);
  const { packed, total } = carryProgress(carryItems);
  return (
    <section className="flex flex-col gap-3 rounded-[16px] border border-genie-border bg-genie-surface p-4" aria-label={`Field visit ${card.job_card_no}`}>
      <div>
        <p className="text-xs font-semibold uppercase leading-[1.4] text-genie-text-secondary">Field visit · {card.job_card_no}</p>
        <p className="text-lg font-semibold text-genie-text">{total > 0 && packed === total ? 'Packed: ready to go' : 'Pack, then go to the site'}</p>
      </div>
      <SiteBlock card={card} />
      <CarryList jobCardId={card.id} items={carryItems} editable={canAct} busy={busy} act={act} api={api} />
      {canAct &&
        (pickingUp ? (
          <PickUpForm card={card} busy={busy} act={act} api={api} onCancel={() => setPickingUp(false)} />
        ) : (
          <button type="button" className="genie-btn-tap-secondary" disabled={busy} onClick={() => setPickingUp(true)}>
            Can&apos;t fix it here: pick up vehicle
          </button>
        ))}
    </section>
  );
}
