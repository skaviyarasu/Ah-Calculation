import React, { useState } from 'react';
import type { JobCardStatus } from '../../lib/vehicleService/index.ts';
import { STATUS_LABEL } from '../../lib/vehicleService/index.ts';

export const field = 'genie-field';

const STATUS_CLASS: Record<JobCardStatus, string> = {
  open: 'border-genie-info-border bg-genie-info-bg text-genie-info-fg',
  completed: 'border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg',
  closed: 'border-genie-success-border bg-genie-success-bg text-genie-success-fg',
};

export function StatusPill({ status }: { status: JobCardStatus }) {
  return <span className={`genie-pill ${STATUS_CLASS[status]}`}>{STATUS_LABEL[status]}</span>;
}

export function ErrorBox({ message }: { message: string | null }) {
  if (!message) return null;
  return <div className="rounded-genie-md border border-[rgba(211,47,47,0.4)] bg-[#fdecec] px-4 py-3 text-sm text-genie-danger-fg">{message}</div>;
}

export function Field({ label, children, className = 'basis-56' }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`flex flex-col gap-1 ${className}`}>
      <span className="genie-label">{label}</span>
      {children}
    </label>
  );
}

export function LinkButton({ children, onClick, disabled, danger }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`mr-3 underline-offset-2 hover:underline disabled:opacity-40 ${danger ? 'text-genie-danger-fg' : 'text-genie-primary'}`}
    >
      {children}
    </button>
  );
}

/**
 * Figma "Kind refusal" (Cell-Grouping-UI, node 164:66; NFR-APP-009 rule 9): what happened, why,
 * and the next step, in amber; never blames. Red is only for a real stop (ErrorBox).
 */
export function KindNotice({ title, children, next, actions }: { title: string; children?: React.ReactNode; next?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div role="status" className="flex items-start gap-2 rounded-[14px] border border-genie-warning-border bg-genie-warning-bg p-3 leading-[1.4] text-genie-warning-fg">
      <span aria-hidden="true" className="flex h-7 shrink-0 items-center justify-center rounded-[14px] bg-genie-warning-fg px-0.5 text-base font-semibold text-white">
        !
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-sm font-semibold">{title}</p>
        {children && <div className="text-xs">{children}</div>}
        {next && <p className="text-xs font-semibold">{next}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** The action button of a KindNotice (the Figma "Undo" slot). */
export function KindNoticeButton({ children, onClick, disabled }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="rounded-genie-md border border-genie-warning-border bg-genie-surface px-3 py-2 text-sm font-semibold leading-[1.4] text-genie-warning-fg hover:bg-genie-warning-bg disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
    </button>
  );
}

export const formatDateTime = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString() : '—');

/** ISO string -> value for <input type="datetime-local"> (local time). */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** <input type="datetime-local"> value -> ISO string (null when empty). */
export const fromLocalInput = (value: string): string | null => (value ? new Date(value).toISOString() : null);

export const errorText = (e: unknown): string => (e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e));

/**
 * A button that asks first, in place: it turns into an amber question with the action and Back
 * (NFR-APP-009 rules 9 and 11: no browser pop-ups). Replaces window.confirm (KAN-107).
 * link: shown as a LinkButton (danger: red text, for removing); otherwise className is the button style.
 */
export function ConfirmButton({
  children,
  question,
  confirmLabel,
  onConfirm,
  className = 'genie-btn-secondary',
  link,
  danger,
  disabled,
  title,
}: {
  children: React.ReactNode;
  question: string;
  confirmLabel: string;
  onConfirm: () => unknown;
  className?: string;
  link?: boolean;
  danger?: boolean;
  disabled?: boolean;
  title?: string;
}) {
  const [asking, setAsking] = useState(false);
  if (asking)
    return (
      <span role="group" aria-label={question} className="inline-flex flex-wrap items-center gap-2 rounded-genie-md border border-genie-warning-border bg-genie-warning-bg px-3 py-2 text-sm leading-[1.4] text-genie-warning-fg">
        <span className="font-semibold">{question}</span>
        <KindNoticeButton
          disabled={disabled}
          onClick={() => {
            setAsking(false);
            onConfirm();
          }}
        >
          {confirmLabel}
        </KindNoticeButton>
        <KindNoticeButton onClick={() => setAsking(false)}>Back</KindNoticeButton>
      </span>
    );
  return link ? (
    <LinkButton danger={danger} disabled={disabled} onClick={() => setAsking(true)}>
      {children}
    </LinkButton>
  ) : (
    <button type="button" className={className} disabled={disabled} title={title} onClick={() => setAsking(true)}>
      {children}
    </button>
  );
}
